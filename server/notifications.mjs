import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { currentUser } from './auth.mjs'
import { appUrl, audit, cloud, requireThat, saveSetting, setting } from './db.mjs'

const edge = cloud && Boolean(process.env.EMAIL_EDGE_TOKEN)
const configured = edge
  ? process.env.EMAIL_EDGE_TOKEN.length >= 32
  : Boolean(process.env.EMAIL_PROVIDER_API_KEY && process.env.EMAIL_FROM)
async function mailSettings(db) {
  const saved = await setting(db, 'integrations')
  return {
    notification_email: saved?.notification_email ?? process.env.NOTIFICATION_EMAIL ?? '',
    email_configured: configured,
  }
}
const titles = {
  lead: 'Новая заявка',
  review: 'Новый отзыв',
  confirmation: 'Заявка получена',
  test: 'Проверка почты',
}

async function enqueue(tx, recipient, template, entityId = null) {
  const key = template + '-' + (entityId || randomUUID()) + '-' + recipient.toLowerCase()
  await tx.query(
    `insert into email_events(event_key,recipient,template,entity_id,status,error_summary)
    values ($1,$2,$3,$4,$5,$6) on conflict(event_key) do nothing`,
    [
      key,
      recipient,
      template,
      entityId,
      configured ? 'queued' : 'unconfigured',
      configured ? '' : 'Отправка не настроена',
    ],
  )
}

export async function notifyLead(tx, id) {
  const { notification_email } = await mailSettings(tx)
  if (notification_email) await enqueue(tx, notification_email, 'lead', id)
}

async function renderMail(db, job) {
  const title = titles[job.template]
  const lines = []
  if (job.template === 'test') lines.push('Почтовый сервис подключён.')
  if (job.template === 'review') lines.push('Новый отзыв ожидает модерации.')
  if (['lead', 'confirmation'].includes(job.template)) {
    const row = await db.one(
      'select public_number::text,name,phone,email,service_title,message from leads where id=$1',
      [job.entity_id],
    )
    lines.push('Заявка № ' + row.public_number)
    if (job.template === 'lead')
      lines.push(row.name, row.phone, row.email, row.service_title || 'Услуга не выбрана', row.message)
    else lines.push('Спасибо за обращение. Мы свяжемся с вами по указанному телефону.')
  }
  if (appUrl && job.template !== 'confirmation') lines.push(appUrl + '/login')
  const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const html =
    '<div style="font:16px/1.5 Arial,sans-serif;max-width:560px;padding:24px;color:#252522"><h1 style="font-size:24px">' +
    title +
    '</h1>' +
    lines.map((s) => '<p>' + escape(s) + '</p>').join('') +
    '</div>'
  return { from: process.env.EMAIL_FROM, to: [job.recipient], subject: title, text: lines.join('\n'), html }
}

async function sendNext(db) {
  const job =
    await db.one(`update email_events set status='sending',attempts=attempts+1,next_at=now()+interval '3 minutes'
    where id=(select id from email_events where status in ('queued','sending') and next_at<=now()
      order by next_at limit 1 for update skip locked) returning *`)
  if (!job) return false
  let response
  try {
    const body = await renderMail(db, job)
    const url = edge
      ? new URL('/functions/v1/mail', process.env.SUPABASE_URL)
      : 'https://api.resend.com/emails'
    const credentials = edge
      ? { 'x-mail-token': process.env.EMAIL_EDGE_TOKEN, apikey: process.env.SUPABASE_ANON_KEY }
      : { authorization: 'Bearer ' + process.env.EMAIL_PROVIDER_API_KEY }
    response = await fetch(url, {
      method: 'POST',
      headers: { ...credentials, 'Content-Type': 'application/json', 'Idempotency-Key': job.id },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    })
    if (response.ok) {
      const result = await response.json()
      await db.query(
        "update email_events set status='sent',sent_at=now(),provider_message_id=$1,error_summary='' where id=$2",
        [result.id, job.id],
      )
      return true
    }
  } catch {
    // Never log a provider response or the recipient's message.
  }
  const retry =
    job.attempts < 4 &&
    (!response || response.status >= 500 || response.status === 429 || response.status === 408)
  const error = response ? 'Ошибка почтового сервиса ' + response.status : 'Нет ответа почтового сервиса'
  await db.query(
    'update email_events set status=$1,error_summary=$2,next_at=now()+$3::interval where id=$4',
    [retry ? 'queued' : 'failed', error, Math.pow(3, job.attempts) + ' minutes', job.id],
  )
  return true
}

export function startNotifications(db) {
  const clients = new Set()
  const push = () => {
    for (const client of clients) client.write('data: refresh\n\n')
  }
  let running,
    closed = false
  async function drain() {
    try {
      for (let i = 0; i < 20 && !closed; i++) if (!(await sendNext(db))) break
    } catch {
      console.warn('Проверьте очередь отправки email')
    } finally {
      running = null
    }
  }
  const wake = () => {
    if (configured && !running && !closed) running = drain()
  }
  const timer = setInterval(wake, 30000)
  timer.unref()
  wake()
  return {
    wake,
    publish: () => {
      push()
      wake()
    },
    stream: (req, res) => {
      res.set({
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'private, no-store',
        'X-Accel-Buffering': 'no',
      })
      res.flushHeaders()
      clients.add(res)
      const ping = setInterval(async () => {
        try {
          if (!(await currentUser(db, req))) return res.end()
          res.write(': keep-alive\n\n')
        } catch {
          res.end()
        }
      }, 25000)
      res.on('close', () => {
        clearInterval(ping)
        clients.delete(res)
      })
    },
    close: async () => {
      closed = true
      clearInterval(timer)
      for (const res of clients) res.end()
      await running
    },
  }
}

export function notificationRoutes(router, db, service) {
  router.get('/stream', service.stream)
  router.get('/mail-settings', async (_req, res) => res.json(await mailSettings(db)))
  router.put('/mail-settings', async (req, res) => {
    const data = z
      .object({
        notification_email: z
          .string()
          .trim()
          .max(254)
          .pipe(z.union([z.literal(''), z.string().email()])),
      })
      .strict()
      .parse(req.body)
    await db.transaction(async (tx) => {
      await saveSetting(tx, 'integrations', data, req.user.id)
      await audit(tx, req.user.id, 'Почта для заявок', 'Сайт', 'mail')
    })
    res.json(await mailSettings(db))
  })
  router.post('/email/test', async (_req, res) => {
    requireThat(configured, 'Почтовый сервис не настроен', 503)
    const { notification_email } = await mailSettings(db)
    requireThat(notification_email, 'Сначала сохраните адрес получателя', 400)
    await enqueue(db, notification_email, 'test')
    service.wake()
    res.status(202).json({ ok: true })
  })
}

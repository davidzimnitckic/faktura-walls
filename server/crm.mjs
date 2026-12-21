import { createHash } from 'node:crypto'
import { z } from 'zod'
import { audit, requireThat, setting } from './db.mjs'
import { notifyLead } from './notifications.mjs'

const uuid = z.string().uuid()
const name = z.string().trim().min(2).max(120)
const message = z.string().trim().max(4000)
const phone = z
  .string()
  .trim()
  .regex(/^[+]?[\d\s().-]{7,35}$/)
  .transform((p) => p.replace(/[^+\d]/g, ''))
  .pipe(z.string().regex(/^[+]?\d{7,15}$/))
const consent = { consent: z.literal(true), website: z.literal('').optional() }
const leadSchema = z.object({
  ...consent,
  name,
  phone,
  email: z.union([z.literal(''), z.string().trim().email().max(254)]).default(''),
  service_id: uuid.nullish(),
  message: message.default(''),
  source: z.string().trim().max(255).default('Сайт'),
})
const reviewSchema = z.object({
  ...consent,
  author_name: name,
  body: message.min(2),
  rating: z.number().int().min(1).max(5).nullish(),
})
async function consentVersion(tx, settings) {
  const version = createHash('sha256').update(settings.privacy).digest('hex')
  await tx.query('insert into consent_revisions(version, body) values($1,$2) on conflict do nothing', [
    version,
    settings.privacy,
  ])
  return version
}
const leadFields =
  'l.id,l.public_number::text,l.name,l.phone,l.email,l.message,l.opened_at,l.created_at,l.service_title'

export function publicForms(router, db, publish) {
  router.post('/public/leads', async (req, res) => {
    const data = leadSchema.parse(req.body)
    const result = await db.transaction(async (tx) => {
      const service = data.service_id
        ? await tx.one('select title from services where id=$1 and is_published for share', [data.service_id])
        : null
      requireThat(!data.service_id || service, 'Выберите доступную услугу', 400)
      const version = await consentVersion(tx, await setting(tx, 'site'))
      const row = await tx.one(
        `insert into leads(name,phone,email,message,source,service_id,service_title,consent_version)
        values ($1,$2,$3,$4,$5,$6,$7,$8) returning id,public_number::text`,
        [
          data.name,
          data.phone,
          data.email,
          data.message,
          data.source,
          data.service_id ?? null,
          service?.title ?? null,
          version,
        ],
      )
      await notifyLead(tx, row.id)
      return row
    })
    publish()
    res.status(201).json({ public_number: result.public_number })
  })
  router.post('/public/reviews', async (req, res) => {
    const data = reviewSchema.parse(req.body)
    await db.transaction(async (tx) => {
      const site = await setting(tx, 'site')
      await tx.query('insert into reviews(author_name,body,rating,consent_version) values ($1,$2,$3,$4)', [
        data.author_name,
        data.body,
        site.ratings ? (data.rating ?? null) : null,
        await consentVersion(tx, site),
      ])
    })
    publish()
    res.status(201).json({ ok: true })
  })
}

function filterLeads(filters) {
  const values = [],
    conditions = []
  const bind = (v) => '$' + values.push(v)
  const { q } = filters
  if (filters.unread === '1') conditions.push('l.opened_at is null')
  if (q) {
    const term = z.string().trim().max(150).parse(q).toLocaleLowerCase('ru')
    const p = bind(term.replace(/^#/, ''))
    const num = term.replace(/[^\d]/g, '')
    const phoneMatch = num ? ' or strpos(l.phone,' + bind(num) + ')>0' : ''
    conditions.push(`(strpos(lower(translate(l.name,'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ','абвгдеёжзийклмнопрстуфхцчшщъыьэюя')),${p})>0
      or strpos(lower(l.email),${p})>0 or strpos(l.public_number::text,${p})>0${phoneMatch})`)
  }
  const where = conditions.length ? ' where ' + conditions.join(' and ') : ''
  return { values, where }
}

export function crmRoutes(router, db, publish) {
  router.get('/summary', async (_req, res) => {
    res.json(
      await db.one(`select
      (select count(*)::int from leads where opened_at is null) as unread,
      (select count(*)::int from reviews where status='pending') as pending`),
    )
  })
  router.get('/leads', async (req, res) => {
    const { where, values } = filterLeads(req.query)
    const page = z.coerce.number().int().min(1).max(10000000).default(1).parse(req.query.page)
    const limit = z.coerce.number().int().min(1).max(100).default(20).parse(req.query.limit)
    const { total } = await db.one('select count(*)::int as total from leads l' + where, values)
    const items = await db.query(
      `select ${leadFields} from leads l${where} order by l.created_at desc, l.public_number desc limit ${limit} offset ${limit * (page - 1)}`,
      values,
    )
    res.json({ items, total })
  })
  router.get('/leads/:id', async (req, res) => {
    const id = uuid.parse(req.params.id)
    const lead = await db.one('select ' + leadFields + ' from leads l where id=$1', [id])
    requireThat(lead)
    const notes = await db.query(
      'select body,created_at from lead_notes where lead_id=$1 order by created_at desc',
      [id],
    )
    res.json({ lead, notes })
  })
  router.post('/leads/:id/open', async (req, res) => {
    const id = uuid.parse(req.params.id)
    const opened = await db.one(
      'update leads set opened_at=now() where id=$1 and opened_at is null returning id',
      [id],
    )
    if (opened) publish()
    else requireThat(await db.one('select id from leads where id=$1', [id]))
    res.json({ ok: true })
  })
  router.delete('/reviews/:id', async (req, res) => {
    const id = uuid.parse(req.params.id)
    await db.transaction(async (tx) => {
      requireThat(await tx.one('delete from reviews where id=$1 returning id', [id]))
      await audit(tx, req.user.id, 'Удаление', 'Отзыв', id)
    })
    publish()
    res.json({ ok: true })
  })
  router.patch('/reviews/:id', async (req, res) => {
    const id = uuid.parse(req.params.id)
    const data = reviewSchema
      .omit({ consent: true, website: true })
      .extend({ status: z.enum(['pending', 'approved', 'rejected', 'archived']) })
      .partial()
      .strict()
      .parse(req.body)
    const review = await db.transaction(async (tx) => {
      const old = await tx.one('select * from reviews where id=$1 for update', [id])
      requireThat(old)
      const row = { ...old, ...data }
      const updated = await tx.one(
        `update reviews set status=$1,author_name=$2,body=$3,rating=$4,moderated_by=$5,updated_at=now() where id=$6
        returning id,author_name,body,rating,status,created_at`,
        [row.status, row.author_name, row.body, row.rating, req.user.id, id],
      )
      await audit(tx, req.user.id, 'Модерация', 'Отзыв', id, {
        old: old.status,
        new: row.status,
        fields: Object.keys(data),
      })
      return updated
    })
    publish()
    res.json(review)
  })
}

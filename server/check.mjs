// Run against an isolated local database with no external connections.
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import express from 'express'
import sharp from 'sharp'

for (const key of [
  'DATABASE_URL',
  'APP_BASE_URL',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_ANON_KEY',
  'EMAIL_PROVIDER_API_KEY',
  'EMAIL_FROM',
  'NOTIFICATION_EMAIL',
  'EMAIL_EDGE_TOKEN',
])
  delete process.env[key]
process.env.NOTIFICATION_EMAIL = 'notify@example.test'
const work = await mkdtemp(path.resolve('.local-check-'))
process.env.DATA_DIR = work
const { installApi } = await import('./api.mjs')
const app = express()
const api = await installApi(app)
const server = app.listen(0, '127.0.0.1')
await new Promise((resolve) => server.once('listening', resolve))
const origin = 'http://127.0.0.1:' + server.address().port
const credentials = (await readFile(path.join(work, 'access.txt'), 'utf8')).trim().split('\n').slice(1)
let cookie = ''
async function call(route, method = 'GET', body, status = 200) {
  const headers = { cookie, origin }
  if (body && !(body instanceof FormData)) {
    headers['content-type'] = 'application/json'
    body = JSON.stringify(body)
  }
  const r = await fetch(origin + (route.startsWith('/media/') ? '' : '/api') + route, {
    method,
    body,
    headers,
  })
  const json = r.headers.get('content-type')?.includes('application/json')
  const result = json ? await r.json() : Buffer.from(await r.arrayBuffer())
  assert.equal(r.status, status, method + ' ' + route + ' → ' + r.status + ' ' + (result?.error || ''))
  if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]
  return result
}
async function login(type) {
  cookie = ''
  const [, email, password] = credentials.find((l) => l.startsWith(type + ' ')).split(' ')
  return call('/auth/login', 'POST', { email, password })
}
try {
  const site = await call('/public')
  for (const p of site.projects)
    for (const file of p.images) {
      for (const src of [file.url, file.thumb])
        assert.equal((await sharp(await call(src)).metadata()).format, 'webp')
      for (const width of file.widths ?? []) {
        const variant = await sharp(await call(file.url + '?w=' + width)).metadata()
        assert.equal(variant.format, 'webp')
        assert.equal(variant.width, width)
        assert.equal(variant.height, Math.round((file.height * width) / file.width))
      }
    }
  for (const route of ['/leads', '/content', '/summary']) await call(route, 'GET', null, 401)
  assert.equal(credentials.filter(Boolean).length, 1)
  const data = {
    name: 'Тестовый клиент',
    phone: '+375 (33) 000 00 01',
    email: 'user@example.test',
    consent: true,
    website: '',
    service_id: site.services[0]?.id,
  }
  await call('/public/leads', 'POST', { ...data, website: 'nospam' }, 400)
  await call('/public/leads', 'POST', { ...data, phone: 'bad' }, 400)
  await call('/public/leads', 'POST', { ...data, consent: false }, 400)
  const lead = await call('/public/leads', 'POST', data, 201)
  await call(
    '/public/reviews',
    'POST',
    { author_name: 'Проверка', body: 'Временная запись', consent: true, rating: 5 },
    201,
  )
  assert.equal(
    (await api.db.one('select r.body from consent_revisions r join leads l on l.consent_version=r.version'))
      .body,
    site.settings.privacy,
  )
  assert.equal((await call('/public')).reviews.length, 0)
  const master = await login('master')
  assert.equal(master.role, 'master')
  assert.equal((await call('/auth/me')).id, master.id)
  for (const route of ['/integrations', '/users', '/audit', '/notifications', '/dashboard'])
    await call(route, 'GET', null, 404)
  assert.deepEqual(await call('/mail-settings'), {
    notification_email: 'notify@example.test',
    email_configured: false,
  })
  await call('/mail-settings', 'PUT', { notification_email: 'not-an-email' }, 400)
  await call('/mail-settings', 'PUT', { notification_email: 'owner@example.test' })
  assert.deepEqual(await call('/mail-settings'), {
    notification_email: 'owner@example.test',
    email_configured: false,
  })
  assert.deepEqual(await call('/summary'), { unread: 1, pending: 1 })
  assert.equal((await call('/leads?unread=1')).total, 1)
  const record = (await call('/leads?q=' + encodeURIComponent('тестовый'))).items[0]
  assert.equal(record.public_number, lead.public_number)
  assert.equal(record.phone, '+375330000001')
  assert.equal(record.email, 'user@example.test')
  assert.equal((await call('/leads?q=user%40example.test')).total, 1)
  assert.deepEqual(await api.db.one('select recipient,status from email_events'), {
    recipient: 'notify@example.test',
    status: 'unconfigured',
  })
  const byId = '/leads/' + record.id
  const events = await fetch(origin + '/api/stream', {
    headers: { cookie, origin },
    signal: AbortSignal.timeout(6000),
  })
  const reader = events.body.getReader()
  await call(byId, 'PATCH', { status: 'completed' }, 404)
  assert.equal((await call(byId)).lead.opened_at, null)
  await call(byId + '/open', 'POST', {})
  assert.ok(new TextDecoder().decode((await reader.read()).value).includes('data: refresh'))
  await reader.cancel()
  await call(byId + '/open', 'POST', {})
  assert.equal((await call('/summary')).unread, 0)
  assert.equal((await call('/leads?unread=1')).total, 0)
  assert.equal((await call('/leads?q=375330000')).total, 1)
  assert.ok((await call(byId)).lead.opened_at)
  const review = (await call('/content')).reviews[0]
  await call('/reviews/' + review.id, 'PATCH', { status: 'approved' })
  assert.equal((await call('/public')).reviews.length, 1)
  await call('/reviews/' + review.id, 'DELETE')
  assert.equal((await call('/content')).reviews.length, 0)
  assert.equal((await call('/public')).reviews.length, 0)
  await call('/email/test', 'POST', {}, 503)
  assert.equal((await api.db.one('select email from leads')).email, 'user@example.test')
  const category = await call('/categories', 'POST', {
    title: 'Тест',
    slug: 'test',
    sort_order: 30,
    is_active: true,
  })
  const image = await sharp({ create: { width: 80, height: 90, channels: 3, background: '#666666' } })
    .png()
    .toBuffer()
  const form = new FormData()
  form.append('file', new Blob([image], { type: 'image/png' }), 'sample.png')
  const bad = new FormData()
  bad.append('file', new Blob(['not a picture'], { type: 'image/jpeg' }), 'sample.jpg')
  await call('/upload', 'POST', bad, 400)
  const file = await call('/upload', 'POST', form)
  await call(file.url)
  assert.equal(file.height, 90)
  const project = await call('/projects', 'POST', {
    title: 'Тест',
    slug: 'test',
    description: 'Проверка',
    status: 'draft',
    is_featured: false,
    category_id: category.id,
    cover_image_id: file.id,
    images: [{ ...file, alt: 'Тест' }],
  })
  await call('/upload/' + file.id, 'DELETE', null, 409)
  await call('/categories/' + category.id, 'DELETE', null, 409)
  cookie = ''
  await call(file.url, 'GET', null, 404)
  assert.equal((await call('/public')).projects.length, site.projects.length)
  await login('master')
  await call('/projects/' + project.id, 'PUT', { ...project, status: 'published' })
  const service = await call('/services', 'POST', {
    title: 'Тест',
    slug: 'test',
    short_description: 'Проверка',
    description: 'Полное описание',
    image: { ...file, alt: 'Обложка' },
    benefits: ['Пример'],
    project_ids: [project.id],
    is_published: false,
  })
  assert.equal((await call('/public')).services.length, site.services.length)
  await call('/services/' + service.id, 'PUT', { ...service, is_published: true })
  assert.equal((await call('/public')).services.length, site.services.length + 1)
  const saved = cookie
  cookie = ''
  await call(file.url)
  cookie = saved
  await call('/projects/' + project.id, 'DELETE')
  await call('/upload/' + file.id, 'DELETE', null, 409)
  assert.equal((await call('/content')).services.find((s) => s.id === service.id).project_ids.length, 0)
  await call('/services/' + service.id, 'DELETE')
  await call('/categories/' + category.id, 'DELETE')
  await call('/upload/' + file.id, 'DELETE')
  await call('/settings', 'PUT', site.settings)
  const previous = cookie
  assert.equal((await call('/auth/forgot', 'POST', { email: master.email })).delivery, 'local')
  const url = await readFile(path.join(work, 'reset-mail.txt'), 'utf8')
  const link = { token: new URL(url).searchParams.get('token'), password: randomUUID() }
  await call('/auth/reset', 'POST', link)
  await call('/auth/reset', 'POST', link, 400)
  assert.equal(
    (await call('/auth/login', 'POST', { email: master.email, password: link.password })).id,
    master.id,
  )
  cookie = previous
  await call('/auth/me', 'GET', null, 401)
  for (let i = 0; i < 5; i++) await call('/public/leads', 'POST', {}, 400)
  await call('/public/leads', 'POST', data, 429)
  for (const [role, id] of [
    ['anon', ''],
    ['authenticated', master.id],
  ]) {
    await api.db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [id])
      await tx.query('set local role ' + role)
      const row = await tx.one(`select wall_role() as role,
        has_table_privilege('profiles','update') as can_change,
        has_table_privilege('app_sessions','select') as can_read`)
      assert.equal(row.role, role === 'anon' ? null : 'master')
      assert.equal(row.can_change, false)
      assert.equal(row.can_read, false)
      if (role === 'anon') {
        for (const table of [
          'leads',
          'lead_notes',
          'lead_events',
          'notifications',
          'audit_logs',
          'profiles',
        ]) {
          assert.equal(
            (await tx.one("select has_table_privilege($1,'select') as granted", [table])).granted,
            false,
          )
        }
      } else {
        const { count } = await tx.one('select count(*)::int from leads')
        assert.equal(count, 0)
      }
    })
  }
  console.log('Проверено: Вход мастера, доступ, формы, фото, заявки, оповещения и отзывы.')
} finally {
  server.close()
  server.closeAllConnections()
  await api.close()
  if (path.dirname(work) === process.cwd() && path.basename(work).startsWith('.local-check-'))
    await rm(work, { recursive: true, force: true })
}

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import express from 'express'
import { once } from 'node:events'
import sharp from 'sharp'

// Standalone integration test. The browser test data and the owner's installation stay untouched.
const root = await mkdtemp(path.resolve('.local-snapshot-test-'))
const restored = path.join(root, 'restored')
for (const k of [
  'DATABASE_URL',
  'APP_BASE_URL',
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'BACKUP_KEY',
])
  delete process.env[k]
process.env.DATA_DIR = path.join(root, 'source')
process.env.BACKUP_DIR = path.join(root, 'copies')
const backup = (...args) =>
  promisify(execFile)(process.execPath, ['server/backup.mjs', ...args], { windowsHide: true })
const { installApi } = await import('./api.mjs')
const app = express()
const api = await installApi(app)
const server = app.listen(0, '127.0.0.1')
await once(server, 'listening')
try {
  let number
  try {
    const origin = 'http://127.0.0.1:' + server.address().port
    const response = await fetch(origin + '/api/public/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Тест копии', phone: '+375290000000', consent: true }),
    })
    assert.equal(response.status, 201)
    number = (await response.json()).public_number
  } finally {
    server.close()
    server.closeAllConnections()
    await api.close()
  }
  const storageDir = process.env.BACKUP_DIR
  process.env.BACKUP_DIR = path.join(process.env.DATA_DIR, 'auth.json')
  await assert.rejects(backup('create'))
  assert.ok(await readFile(path.join(process.env.DATA_DIR, 'backup-failed.txt'), 'utf8'))
  process.env.BACKUP_DIR = storageDir
  await backup('create')
  const [stamp] = await readdir(process.env.BACKUP_DIR)
  const copy = path.join(process.env.BACKUP_DIR, stamp)
  await backup('verify', copy)
  await backup('restore', copy, restored)
  const { PGlite } = await import('@electric-sql/pglite')
  const db = new PGlite(path.join(restored, 'pg').replaceAll('\\', '/'))
  try {
    const query = async (sql) => (await db.query(sql)).rows
    const leads = await query('select public_number::text, name from leads')
    assert.deepEqual(leads, [{ public_number: number, name: 'Тест копии' }])
    assert.equal((await query('select * from app_sessions')).length, 0)
    const assets = await query('select url,thumb from media_assets')
    assert.ok(assets.length)
    for (const asset of assets)
      for (const kind of ['url', 'thumb']) {
        const media = path.join(
          restored,
          'photos',
          kind === 'url' ? 'processed' : 'thumbnails',
          path.basename(asset[kind]),
        )
        assert.equal((await sharp(await readFile(media)).metadata()).format, 'webp')
      }
    const ids = await query('select id from profiles')
    const local = JSON.parse(await readFile(path.join(restored, 'auth.json'), 'utf8'))
    assert.equal(ids.length, 1)
    for (const { id } of ids) assert.ok(local[id])
    console.log('Восстановлены заявка, кабинет мастера и ' + assets.length + ' фото с миниатюрами.')
  } finally {
    await db.close()
  }
} finally {
  if (path.dirname(root) === process.cwd() && path.basename(root).startsWith('.local-snapshot-test-'))
    await rm(root, { recursive: true, force: true, maxRetries: 3 })
}

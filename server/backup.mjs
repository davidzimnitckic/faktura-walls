import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'node:crypto'
import { mkdir, readFile, writeFile, rename, access, readdir } from 'node:fs/promises'
import path from 'node:path'
import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { cloud, dataDir, connectDb, bucket, saveSetting } from './db.mjs'
import { lockLocal } from './lock.mjs'

const [command = 'create', source, destination] = process.argv.slice(2)
const root = path.resolve(process.env.BACKUP_DIR || 'backups')
const now = new Date().toISOString()
const hash = (data) => createHash('sha256').update(data).digest('hex')

async function keyForBackup() {
  if (process.env.BACKUP_KEY) {
    const value = Buffer.from(process.env.BACKUP_KEY, 'base64')
    if (value.length !== 32) throw Error('BACKUP_KEY должен содержать 32 байта в Base64')
    return value
  }
  if (cloud) throw Error('Укажите BACKUP_KEY отдельно от архива')
  const file = path.join(dataDir, 'backup.key')
  if (command === 'create') {
    await writeFile(file, randomBytes(32).toString('base64'), { flag: 'wx', mode: 0o600 }).catch((e) => {
      if (e.code !== 'EEXIST') throw e
    })
  }
  return Buffer.from(await readFile(file, 'utf8'), 'base64')
}
let key
function seal(name, plain) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from(name))
  return Buffer.concat([iv, cipher.update(plain), cipher.final(), cipher.getAuthTag()])
}
function open(name, bytes) {
  const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12))
  cipher.setAAD(Buffer.from(name))
  cipher.setAuthTag(bytes.subarray(-16))
  return Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()])
}

async function pgDump() {
  const url = new URL(process.env.DATABASE_URL)
  const child = spawn(
    'pg_dump',
    ['--format=custom', '--no-owner', '--schema=public', '--exclude-table-data=public.app_sessions'],
    {
      windowsHide: true,
      env: {
        ...process.env,
        PGHOST: url.hostname,
        PGPORT: url.port || '5432',
        PGDATABASE: url.pathname.slice(1),
        PGUSER: decodeURIComponent(url.username),
        PGPASSWORD: decodeURIComponent(url.password),
        PGSSLMODE: 'verify-full',
      },
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  )
  return new Promise((resolve, reject) => {
    const parts = []
    child.stdout.on('data', (part) => parts.push(part))
    child.on('error', reject)
    child.on('close', (code) =>
      code === 0 ? resolve(Buffer.concat(parts)) : reject(Error('pg_dump завершился с кодом ' + code)),
    )
  })
}

async function create() {
  if (!cloud) await access(path.join(dataDir, 'auth.json'))
  else if (!process.env.BACKUP_DIR)
    throw Error('Для облачной базы укажите отдельное защищённое хранилище BACKUP_DIR')
  const dir = path.join(root, now.replace(/[:.]/g, '-'))
  await mkdir(root, { recursive: true, mode: 0o700 })
  await mkdir(dir + '.partial', { mode: 0o700 })
  const files = []
  async function add(name, bytes) {
    const file = String(files.length).padStart(6, '0') + '.bin'
    await writeFile(path.join(dir + '.partial', file), seal(name, bytes), { flag: 'wx', mode: 0o600 })
    files.push({ file, name, digest: hash(bytes) })
  }
  const db = await connectDb()
  try {
    if (cloud) {
      await add('public.dump', await pgDump())
      const storage = db.admin.storage.from(bucket)
      for (let offset = 0; ; offset += 100) {
        const { data, error } = await storage.list('', {
          limit: 100,
          offset,
          sortBy: { column: 'name', order: 'asc' },
        })
        if (error) throw Error('Не удалось получить список Storage')
        for (const row of data) {
          if (!/^[a-zA-Z0-9_-]+\.webp$/.test(row.name))
            throw Error('Неизвестный объект в Storage. Требуется проверка.')
          const download = await storage.download(row.name)
          if (download.error) throw Error('Ошибка копирования Storage')
          await add('storage/' + row.name, Buffer.from(await download.data.arrayBuffer()))
        }
        if (data.length < 100) break
      }
    } else {
      const data = await db.raw.dumpDataDir('gzip')
      await add('pg.tar.gz', Buffer.from(await data.arrayBuffer()))
      await add('auth.json', await readFile(path.join(dataDir, 'auth.json')))
      for (const folder of ['photos/processed', 'photos/thumbnails', 'media']) {
        const origin =
          folder === 'media' || existsSync(path.join(dataDir, 'photos')) ? path.join(dataDir, folder) : folder
        const names = await readdir(origin).catch((e) => {
          if (e.code === 'ENOENT') return []
          throw e
        })
        for (const filename of names.filter((n) => /^[\w-]+\.webp$/.test(n)))
          await add(folder + '/' + filename, await readFile(path.join(origin, filename)))
      }
    }
    const assets = await db.query('select url,thumb from media_assets')
    const copied = new Set(files.map((x) => '/media/' + path.basename(x.name)))
    if (assets.some((row) => !copied.has(row.url) || !copied.has(row.thumb)))
      throw Error('В копии отсутствуют фотографии из каталога')
    await writeFile(
      path.join(dir + '.partial', 'index.bin'),
      seal('index', Buffer.from(JSON.stringify({ version: 1, cloud, now, files }))),
      { mode: 0o600 },
    )
    await check(dir + '.partial')
    await rename(dir + '.partial', dir)
    if (cloud) await saveSetting(db, 'backup_at', now)
    else await writeFile(path.join(dataDir, 'backup-ok.txt'), now)
    console.log('Копия сохранена и проверена', dir)
  } finally {
    await db.close()
  }
}

async function check(directory, output) {
  const manifest = JSON.parse(
    open('index', await readFile(path.join(directory, 'index.bin'))).toString('utf8'),
  )
  if (manifest.version !== 1) throw Error('Неизвестный формат копии')
  if (output) await mkdir(output, { mode: 0o700 })
  let dump
  for (const entry of manifest.files) {
    if (!/^\d+\.bin$/.test(entry.file) || !/^([\w-]+\/)*[\w-]+(\.[\w-]+)+$/.test(entry.name))
      throw Error('Некорректный путь')
    const data = open(entry.name, await readFile(path.join(directory, entry.file)))
    if (hash(data) !== entry.digest) throw Error('Ошибка контрольной суммы')
    if (!output) continue
    if (entry.name === 'pg.tar.gz') dump = data
    else {
      const out = path.join(output, entry.name)
      await mkdir(path.dirname(out), { recursive: true, mode: 0o700 })
      await writeFile(out, data, { flag: 'wx', mode: 0o600 })
    }
  }
  if (output && !manifest.cloud) {
    if (!dump) throw Error('Не найден архив PostgreSQL')
    const { PGlite } = await import('@electric-sql/pglite')
    const pg = new PGlite(path.resolve(output, 'pg').replaceAll('\\', '/'), { loadDataDir: new Blob([dump]) })
    try {
      await pg.exec('delete from app_sessions')
      const result = await pg.query(
        'select (select count(*) from leads) leads,(select count(*) from portfolio_projects) projects,(select count(*) from profiles) accounts',
      )
      console.log('Данные в восстановленной базе', result.rows[0])
    } finally {
      await pg.close()
    }
  }
  console.log('Файлов проверено', manifest.files.length)
}
if (command === 'create') {
  const release = await lockLocal()
  try {
    key = await keyForBackup()
    await create()
  } catch (error) {
    try {
      if (cloud) {
        const statusDb = await connectDb()
        try {
          await saveSetting(statusDb, 'backup_failed_at', now)
        } finally {
          await statusDb.close()
        }
      } else {
        await writeFile(path.join(dataDir, 'backup-failed.txt'), now)
      }
    } catch {
      console.error('Статус резервирования недоступен. Проверьте журнал службы.')
    }
    throw error
  } finally {
    await release()
  }
} else if (command === 'verify' && source) {
  key = await keyForBackup()
  await check(source)
} else if (command === 'restore' && source && destination) {
  key = await keyForBackup()
  await check(source)
  await check(source, path.resolve(destination))
  console.log('Восстановлено в новый каталог', destination)
} else throw Error('npm run backup -- create | verify <копия> | restore <копия> <новая папка>')

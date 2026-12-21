import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { existsSync, readdirSync } from 'node:fs'
import multer from 'multer'
import sharp from 'sharp'
import { currentUser } from './auth.mjs'
import { audit, bucket, cloud, dataDir, requireThat } from './db.mjs'

const limit = Number(process.env.UPLOAD_MB || 12)
if (!Number.isFinite(limit) || limit <= 0 || limit > 100)
  throw Error('UPLOAD_MB должен быть положительным числом до 100')
const mediaDir = path.join(dataDir, 'media')
const validName = /^[a-zA-Z0-9_-]+\.webp$/
const photoRoot = existsSync(path.join(dataDir, 'photos')) ? path.join(dataDir, 'photos') : 'photos'
const source = (file, thumb) => path.resolve(photoRoot, thumb ? 'thumbnails' : 'processed', file)

// A derivative belongs to its original asset and inherits the same visibility.
// Restored older catalogues and CRM uploads can use the regular two-size fallback.
const widths = new Map()
const variantsDir = path.resolve(photoRoot, 'thumbnails')
if (!cloud && existsSync(variantsDir)) {
  for (const name of readdirSync(variantsDir)) {
    const match = /^([\w-]+)-(320|864|1152)\.webp$/.exec(name)
    if (!match) continue
    const file = match[1] + '.webp'
    if (!widths.has(file)) widths.set(file, [])
    widths.get(file).push(Number(match[2]))
  }
}
export function withSizes(photo) {
  const available = photo && widths.get(path.basename(photo.url))
  if (available) photo.widths = available
  return photo
}

async function upload(db, file, buffer, seed = false) {
  if (!cloud) {
    await mkdir(mediaDir, { recursive: true })
    return writeFile(path.join(mediaDir, file), buffer, { flag: 'wx' })
  }
  const { error } = await db.admin.storage
    .from(bucket)
    .upload(file, buffer, { contentType: 'image/webp', upsert: seed })
  requireThat(!error, 'Хранилище недоступно. Проверьте настройки Storage', 503)
}

async function register(db, p, user = null) {
  await db.query(
    'insert into media_assets(id,url,thumb,width,height,uploaded_by) values($1,$2,$3,$4,$5,$6)',
    [p.id, p.url, p.thumb, p.width, p.height, user],
  )
}

export async function importAsset(db, p) {
  if (await db.one('select 1 from media_assets where id=$1', [p.id])) return
  for (const url of [p.url, p.thumb]) {
    const file = path.basename(url)
    requireThat(
      validName.test(file) && url === '/media/' + file,
      'Проверьте путь импортируемой фотографии',
      400,
    )
    const bytes = await readFile(source(file, url === p.thumb))
    if (cloud) await upload(db, file, bytes, true)
  }
  await register(db, p)
}

export function mediaReader(db) {
  const swatches = new Map()
  return async (req, res) => {
    const file = req.params.file
    requireThat(validName.test(file))
    const row = await db.one(
      `select m.uploaded_by,m.thumb=$1 as thumbnail,
      (exists(select from portfolio_images i join portfolio_projects p on p.id=i.project_id
        join portfolio_categories c on c.id=p.category_id where i.id=m.id and p.status='published' and c.is_active)
       or exists(select from services s where s.image_id=m.id and s.is_published)
       or exists(select from site_settings where key='site' and value->>'logo'=m.url)) as visible
      from media_assets m where m.url=$1 or m.thumb=$1`,
      ['/media/' + file],
    )
    requireThat(row && (row.visible || (await currentUser(db, req))))
    res.type('webp').set('Cache-Control', row.visible ? 'private, no-cache' : 'private, no-store')
    const swatch = row.thumbnail && req.query.swatch === '1'
    if (swatch && swatches.has(file)) return res.send(swatches.get(file))
    if (
      !row.thumbnail &&
      !row.uploaded_by &&
      req.query.w &&
      widths.get(file)?.includes(Number(req.query.w))
    ) {
      const variant = file.slice(0, -5) + '-' + Number(req.query.w) + '.webp'
      return res.sendFile(source(variant, true), { cacheControl: false, dotfiles: 'allow' })
    }
    const localPath = row.uploaded_by ? path.join(mediaDir, file) : source(file, row.thumbnail)
    if (!cloud && !swatch) return res.sendFile(localPath, { cacheControl: false, dotfiles: 'allow' })
    let bytes
    if (cloud) {
      const { data, error } = await db.admin.storage.from(bucket).download(file)
      requireThat(!error)
      bytes = Buffer.from(await data.arrayBuffer())
    } else bytes = await readFile(localPath)
    if (swatch) {
      bytes = await sharp(bytes)
        .resize(144, 144, { fit: 'cover', position: 'centre' })
        .webp({ quality: 82 })
        .toBuffer()
      if (swatches.size >= 96) swatches.delete(swatches.keys().next().value)
      swatches.set(file, bytes)
    }
    res.send(bytes)
  }
}

async function processImage(file) {
  const format = path.extname(file.originalname).toLowerCase().slice(1).replace(/^jpg$/, 'jpeg')
  const invalid = 'Поддерживаются только исправные файлы JPEG, WebP или PNG до 45 мегапикселей'
  requireThat(['jpeg', 'webp', 'png'].includes(format) && file.mimetype === 'image/' + format, invalid, 400)
  try {
    const photo = sharp(file.buffer, { limitInputPixels: 45000000, failOn: 'warning' })
    const meta = await photo.metadata()
    requireThat(meta.format === format && (meta.pages ?? 1) === 1, invalid, 400)
    const scaled = (n, q) =>
      photo
        .clone()
        .rotate()
        .resize(n, n, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: q })
        .toBuffer({ resolveWithObject: true })
    const main = await scaled(2300, 89)
    const thumb = await sharp(main.data)
      .resize({ width: 640, withoutEnlargement: true })
      .webp({ quality: 83 })
      .toBuffer({ resolveWithObject: true })
    return [main, thumb]
  } catch {
    requireThat(false, invalid, 400)
  }
}

export function mediaRoutes(router, db) {
  const parse = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: limit * 1024 * 1024, files: 1, fields: 1 },
  })
  router.post('/upload', parse.single('file'), async (req, res) => {
    requireThat(req.file, 'Выберите файл', 400)
    const [main, thumb] = await processImage(req.file)
    const id = randomUUID()
    const result = {
      id,
      url: '/media/' + id + '.webp',
      thumb: '/media/' + id + '-sm.webp',
      alt: '',
      caption: '',
      sort_order: 0,
      width: main.info.width,
      height: main.info.height,
    }
    await upload(db, id + '.webp', main.data)
    await upload(db, id + '-sm.webp', thumb.data)
    await db.transaction(async (tx) => {
      await register(tx, result, req.user.id)
      await audit(tx, req.user.id, 'Загрузка', 'Фото', id)
    })
    res.json(result)
  })
  router.delete('/upload/:id', async (req, res) => {
    const id = req.params.id
    await db.transaction(async (tx) => {
      const row = await tx.one('select * from media_assets where id=$1 for update', [id])
      requireThat(row)
      requireThat(row.uploaded_by, 'Исходные материалы защищены от удаления', 409)
      requireThat(
        !(await tx.one("select 1 from site_settings where key='site' and value->>'logo'=$1", [row.url])),
        'Изображение используется как логотип',
        409,
      )
      await tx.query('delete from media_assets where id=$1', [id])
      await audit(tx, req.user.id, 'Удаление', 'Фото', id)
      const names = [path.basename(row.url), path.basename(row.thumb)]
      if (cloud) {
        const { error } = await db.admin.storage.from(bucket).remove(names)
        requireThat(!error, 'Не удалось удалить объект в Storage', 503)
      } else {
        for (const name of names) await rm(path.join(mediaDir, name), { force: true })
      }
    })
    res.json({ ok: true })
  })
}

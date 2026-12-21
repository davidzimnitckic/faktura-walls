import express from 'express'
import cookieParser from 'cookie-parser'
import { rateLimit } from 'express-rate-limit'
import { ZodError } from 'zod'
import { connectDb, cloud, appUrl } from './db.mjs'
import { authRoutes, provisionLocal } from './auth.mjs'
import { contentRoutes, provisionContent, readSite } from './content.mjs'
import { mediaReader, mediaRoutes } from './media.mjs'
import { publicForms, crmRoutes } from './crm.mjs'
import { notificationRoutes, startNotifications } from './notifications.mjs'

const fieldNames = {
  name: 'имя',
  author_name: 'имя',
  phone: 'телефон',
  email: 'почта',
  consent: 'согласие',
  rating: 'оценка',
  body: 'текст',
  message: 'комментарий',
  slug: 'адрес страницы',
  password: 'пароль',
  title: 'название',
  category_id: 'категория',
}

function errors(err, _req, res, _next) {
  if (res.headersSent) return res.destroy()
  if (err.publicStatus) return res.status(err.publicStatus).json({ error: err.message })
  if (err instanceof ZodError) {
    const field = err.issues[0]?.path?.[0]
    return res.status(400).json({
      error: fieldNames[field] ? 'Проверьте поле «' + fieldNames[field] + '»' : 'Проверьте заполнение формы',
    })
  }
  if (err.code === '23505') return res.status(409).json({ error: 'Такой адрес или запись уже существует' })
  if (err.code === '23503')
    return res.status(409).json({ error: 'У записи есть связи. Сначала измените связанные записи.' })
  if (err.status === 413 || err.code === 'LIMIT_FILE_SIZE')
    return res.status(413).json({ error: 'Слишком большой объём данных' })
  if (
    ['22P02', '22021', '23514', '22007', '22003'].includes(err.code) ||
    err.status === 400 ||
    err.name === 'MulterError'
  )
    return res.status(400).json({ error: 'Проверьте отправленные данные' })
  if (err.status === 404 || err.code === 'ENOENT') return res.status(404).json({ error: 'Файл не найден' })
  console.error('Ошибка API', err.name, err.code || '', err.position || '')
  res.status(500).json({ error: 'Не удалось обработать запрос. Повторите попытку.' })
}

export async function installApi(app) {
  const db = await connectDb()
  try {
    await provisionContent(db)
    await provisionLocal(db)
  } catch (error) {
    await db.close()
    throw error
  }
  const live = startNotifications(db)
  const getPublic = () => readSite(db)
  const router = express.Router()
  app.use(cookieParser())
  app.use((req, res, next) => {
    const host = req.get('host') || ''
    if (!cloud && !/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(host)) return res.status(403).end()
    if (
      req.method !== 'GET' &&
      req.method !== 'HEAD' &&
      req.headers.origin &&
      req.headers.origin !== (cloud ? appUrl : 'http://' + host)
    )
      return res.status(403).json({ error: 'Недопустимый источник запроса' })
    next()
  })
  app.get('/media/:file', mediaReader(db), errors)
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store')
    next()
  })
  router.use(express.json({ limit: '512kb' }))
  router.get('/public', async (_req, res) => res.json(await getPublic()))
  router.use(
    '/public',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 10,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Много обращений с этого адреса. Повторите через 15 минут.' },
    }),
  )
  publicForms(router, db, live.publish)
  authRoutes(router, db)
  contentRoutes(router, db)
  mediaRoutes(router, db)
  crmRoutes(router, db, live.publish)
  notificationRoutes(router, db, live)
  router.use(errors)
  app.use('/api', router)
  return {
    getPublic,
    db,
    close: async () => {
      await live.close()
      await db.close()
    },
  }
}

import { lockLocal } from './lock.mjs'
import { createServer as createHttpServer } from 'node:http'
import express from 'express'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { installApi } from './api.mjs'

const prod = process.argv.includes('--production')
const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 5173)
const origin = new URL(process.env.APP_BASE_URL || 'http://127.0.0.1:' + port).origin
const external = !['localhost', '127.0.0.1', '::1'].includes(host)
if (external && (!prod || !process.env.DATABASE_URL || !origin.startsWith('https://')))
  throw new Error('Внешний доступ только с HTTPS, Supabase и production-сборкой.')
const indexable = prod && process.env.PUBLIC_INDEX === 'true' && origin.startsWith('https://')
const app = express()
const server = createHttpServer(app)
app.disable('x-powered-by')
if (process.env.TRUST_PROXY_HOPS) app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS))
app.use((req, res, next) => {
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.set('X-Content-Type-Options', 'nosniff')
  res.set('X-Frame-Options', 'DENY')
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  if (prod)
    res.set(
      'Content-Security-Policy',
      "default-src 'self'; base-uri 'self'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; img-src 'self' blob: data:; connect-src 'self'; object-src 'none'",
    )
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'private, no-store')
  if (
    req.method !== 'GET' &&
    req.method !== 'HEAD' &&
    req.headers.origin &&
    req.headers.origin !== origin &&
    !(!external && ['http://localhost:' + port, 'http://127.0.0.1:' + port].includes(req.headers.origin))
  )
    return res.status(403).json({ error: 'Недопустимый источник запроса' })
  next()
})
const unlock = await lockLocal()
const api = await installApi(app)
app.use('/api', (_req, res) => res.status(404).json({ error: 'Метод не найден' }))
app.get('/index.html', (_req, res) => res.redirect(308, '/'))
app.get('/robots.txt', (_req, res) =>
  res
    .type('text/plain')
    .send(
      'User-agent: *\n' +
        (indexable
          ? ['admin', 'master', 'login', 'api/', 'reset-password', 'forgot-password']
              .map((route) => 'Disallow: /' + route)
              .join('\n') +
            '\nSitemap: ' +
            origin +
            '/sitemap.xml'
          : 'Disallow: /') +
        '\n',
    ),
)
app.get('/sitemap.xml', async (_req, res) => {
  const { projects, services } = await api.getPublic()
  const urls = [
    '/',
    '/services',
    '/portfolio',
    '/contacts',
    '/reviews',
    '/privacy',
    ...projects.map((p) => '/portfolio/' + encodeURIComponent(p.slug)),
    ...services.map((s) => '/services/' + encodeURIComponent(s.slug)),
  ]
  res
    .type('application/xml')
    .send(
      '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
        urls.map((u) => '<url><loc>' + origin + u + '</loc></url>').join('') +
        '</urlset>',
    )
})
let vite, template, render
if (prod) {
  app.use('/assets', express.static('dist/client/assets', { immutable: true, maxAge: '1y' }))
  app.use(express.static('dist/client', { index: false, redirect: false, extensions: false }))
  template = await readFile('dist/client/index.html', 'utf8')
  ;({ render } = await import('../dist/server/ssr.js'))
} else {
  const { createServer } = await import('vite')
  vite = await createServer({
    server: {
      middlewareMode: true,
      host: '127.0.0.1',
      hmr: { server },
      watch: { ignored: ['**/.local*/**', '**/backups/**', '**/photos/**', '**/test-results/**'] },
    },
    appType: 'custom',
  })
  app.use(vite.middlewares)
}
app.use(async (req, res, next) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.sendStatus(405)
    if (req.path !== '/' && req.path.endsWith('/') && !req.path.startsWith('//'))
      return res.redirect(308, req.path.replace(/\/+$/, '') + req.url.slice(req.path.length))
    if (path.extname(req.path)) return res.sendStatus(404)
    const source = prod
      ? template
      : await vite.transformIndexHtml(req.path, await readFile('index.html', 'utf8'))
    const ssr = prod ? render : (await vite.ssrLoadModule('/src/ssr.tsx')).render
    const category =
      req.path === '/portfolio' && typeof req.query.category === 'string' ? req.query.category : ''
    const response = ssr(req.path, await api.getPublic(), origin, indexable, category)
    const replacements = {
      '<!--head-->': response.head,
      '<!--app-->': response.html,
      '<!--data-->': response.data,
    }
    res
      .status(response.status)
      .set('Cache-Control', 'no-store')
      .type('html')
      .send(source.replace(/<!--(?:head|app|data)-->/g, (k) => replacements[k]))
  } catch (error) {
    vite?.ssrFixStacktrace(error)
    next(error)
  }
})
app.use((err, req, res, _next) => {
  console.error(prod ? 'Ошибка запроса: ' + err.name : err)
  if (!res.headersSent) res.status(500).json({ error: 'Не удалось загрузить страницу. Попробуйте ещё раз.' })
})
server.listen(port, host, () => console.log('Сайт доступен по адресу ' + origin))
async function close() {
  server.close()
  server.closeAllConnections()
  await vite?.close()
  await api.close()
  await unlock()
  process.exit(0)
}
process.once('SIGINT', close)
process.once('SIGTERM', close)

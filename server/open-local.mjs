import { spawn } from 'node:child_process'
import { once } from 'node:events'

const url = 'http://127.0.0.1:5173/'
const running = await fetch(url + 'api/public', { signal: AbortSignal.timeout(1800) })
  .then(async (r) => {
    const data = await r.json()
    return Array.isArray(data.projects) && !!data.settings?.hero_title
  })
  .catch(() => false)
let server
if (!running) {
  const env = {
    ...process.env,
    PORT: '5173',
    HOST: '127.0.0.1',
    DATA_DIR: '.local',
    APP_BASE_URL: url.slice(0, -1),
    DATABASE_URL: '',
    SUPABASE_URL: '',
    SUPABASE_ANON_KEY: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
    PUBLIC_INDEX: 'false',
  }
  server = spawn(process.execPath, ['--env-file-if-exists=.env', 'server/entry.mjs', '--production'], {
    windowsHide: true,
    env,
    stdio: ['inherit', 'pipe', 'inherit'],
  })
  server.stdout.pipe(process.stdout)
  const ready = await Promise.race([
    once(server.stdout, 'data').then(() => true),
    once(server, 'exit').then(() => false),
  ])
  if (!ready) process.exit(1)
  console.log('Кабинет — ' + url + 'login')
  console.log('Данные для первого входа — .local\\access.txt')
  console.log('Оставьте это окно открытым на время работы. Для остановки нажмите Ctrl+C.')
}
if (process.platform === 'win32') {
  const open = spawn('explorer.exe', [url], { windowsHide: true, detached: true, stdio: 'ignore' })
  open.on('error', () => console.log('Откройте в браузере ' + url))
  open.unref()
}
if (server) {
  const [code] = await once(server, 'exit')
  process.exitCode = code || 0
}

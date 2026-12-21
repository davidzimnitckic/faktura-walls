import { randomBytes, randomUUID, createHash, timingSafeEqual, scrypt } from 'node:crypto'
import { readFile, writeFile, rename } from 'node:fs/promises'
import { promisify } from 'node:util'
import { z } from 'zod'
import { rateLimit } from 'express-rate-limit'
import { appUrl, audit, cloud, dataDir, requireThat } from './db.mjs'

const token = () => randomBytes(32).toString('base64url')
const hash = (value) => createHash('sha256').update(value).digest('hex')
const passwordHash = async (value, salt) =>
  promisify(scrypt)(value, salt, 64, { N: 32768, maxmem: 64 * 1024 * 1024 })
const credentials = dataDir + '/auth.json'
const email = z.string().trim().email().max(254).toLowerCase()
const password = z.string().min(10).max(128)
const fields = 'p.id,p.full_name,p.email,p.role,p.is_active,p.last_sign_in_at'
const cookie = 'wall_session'
const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: cloud, path: '/' }
const invalidLink = 'Ссылка недействительна или её срок истёк. Запросите новую.'
const denied = 'Неверный адрес, пароль или учётная запись неактивна.'
const success = { ok: true }

async function changeLocalPassword(id, value) {
  const salt = token()
  const key = await passwordHash(value, salt)
  const entries = JSON.parse(
    await readFile(credentials, 'utf8').catch((err) => {
      if (err.code === 'ENOENT') return '{}'
      throw err
    }),
  )
  entries[id] = { salt, hash: key.toString('hex') }
  await writeFile(credentials + '.tmp', JSON.stringify(entries), { mode: 0o600 })
  await rename(credentials + '.tmp', credentials)
}

async function verifyLocalPassword(id, value) {
  const entry = JSON.parse(await readFile(credentials, 'utf8'))[id]
  const key = await passwordHash(value, entry?.salt || token())
  return entry && timingSafeEqual(key, Buffer.from(entry.hash, 'hex'))
}

export async function provisionLocal(db) {
  if (cloud) return
  const access = dataDir + '/access.txt'
  const header = 'Локальный вход мастера. Не отправляйте этот файл и удалите после сохранения пароля.'
  const current = await db.one("select email from profiles where is_active and role='master'")
  if (current) {
    // Migrate only the generated initial login file, never reset an existing password.
    const old = await readFile(access, 'utf8').catch((err) => {
      if (err.code !== 'ENOENT') throw err
    })
    if (old && /^admin /m.test(old)) {
      const row = old.split(/\r?\n/).find((s) => s.split(' ')[1] === current.email)
      if (row) {
        await writeFile(access + '.tmp', [header, row.replace(/^admin /, 'master '), ''].join('\n'), {
          mode: 0o600,
        })
        await rename(access + '.tmp', access)
      }
    }
    return
  }
  if (await db.one('select 1 from profiles limit 1')) throw Error('Нет действующего профиля мастера')
  await db.transaction(async (tx) => {
    const id = randomUUID()
    const address = 'master@local.test'
    const secret = randomBytes(18).toString('base64url')
    await tx.query('insert into auth.users(id) values($1)', [id])
    await tx.query("insert into profiles(id,full_name,email,role) values($1,'Мастер',$2,'master')", [
      id,
      address,
    ])
    await changeLocalPassword(id, secret)
    await writeFile(access, [header, 'master ' + address + ' ' + secret, ''].join('\n'), { mode: 0o600 })
  })
}

async function createSession(db, userId, kind = 'login') {
  const secret = token()
  await db.query(
    "delete from app_sessions where expires_at<=now() or (user_id=$1 and kind='reset' and $2='reset')",
    [userId, kind],
  )
  await db.query('insert into app_sessions values($1,$2,now()+$3::interval,$4)', [
    hash(secret),
    userId,
    kind === 'login' ? '12 hours' : '30 minutes',
    kind,
  ])
  return secret
}

export function currentUser(db, req) {
  const value = req.cookies?.[cookie]
  if (typeof value !== 'string') return undefined
  return db.one(
    `select ${fields} from profiles p join app_sessions s on p.id=s.user_id
    where p.is_active and p.role='master' and s.token_hash=$1 and s.kind='login' and s.expires_at>now()`,
    [hash(value)],
  )
}

async function resetLink(db, user, req) {
  if (cloud) {
    const { error } = await db
      .auth()
      .resetPasswordForEmail(user.email, { redirectTo: appUrl + '/reset-password' })
    requireThat(!error, 'Не удалось запросить письмо в Supabase Auth', 502)
    return success
  }
  const secret = await createSession(db, user.id, 'reset')
  const base = appUrl || 'http://' + req.get('host')
  return { invite_url: base + '/reset-password?token=' + secret }
}

export function authRoutes(router, db) {
  const throttle = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 16,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Много попыток. Попробуйте позже.' },
  })
  router.post('/auth/login', throttle, async (req, res) => {
    const data = z.object({ email, password: z.string().min(1).max(128) }).parse(req.body)
    const user = await db.one(`select ${fields} from profiles p where p.email=$1 and p.role='master'`, [
      data.email,
    ])
    if (cloud) {
      const auth = db.auth()
      const result = await auth.signInWithPassword(data)
      requireThat(!result.error && result.data.user?.id === user?.id, denied, 401)
      await auth.signOut({ scope: 'local' })
    } else {
      requireThat(await verifyLocalPassword(user?.id, data.password), denied, 401)
    }
    requireThat(user?.is_active, denied, 401)
    const secret = await db.transaction(async (tx) => {
      user.last_sign_in_at = (
        await tx.one(
          'update profiles set last_sign_in_at=now() where id=$1 and is_active returning last_sign_in_at',
          [user.id],
        )
      ).last_sign_in_at
      await audit(tx, user.id, 'Вход', 'Пользователь', user.id)
      return createSession(tx, user.id)
    })
    res.cookie(cookie, secret, { ...cookieOptions, maxAge: 12 * 60 * 60 * 1000 }).json(user)
  })
  router.post('/auth/logout', async (req, res) => {
    if (typeof req.cookies[cookie] === 'string')
      await db.query('delete from app_sessions where token_hash=$1', [hash(req.cookies[cookie])])
    res.clearCookie(cookie, cookieOptions).json(success)
  })
  router.post('/auth/forgot', throttle, async (req, res) => {
    const address = email.parse(req.body?.email)
    const user = await db.one('select id,email from profiles where is_active and email=$1', [address])
    if (user) {
      try {
        const { invite_url } = await resetLink(db, user, req)
        if (!cloud) await writeFile(dataDir + '/reset-mail.txt', invite_url + '\n', { mode: 0o600 })
      } catch {
        await audit(db, null, 'Ошибка отправки ссылки', 'Пользователь', user.id)
      }
    }
    res.json({ ...success, delivery: cloud ? 'email' : 'local' })
  })
  router.post('/auth/reset', throttle, async (req, res) => {
    const data = z
      .object({
        token: z.string().min(20).max(512),
        type: z.enum(['invite', 'recovery']).default('recovery'),
        password,
      })
      .parse(req.body)
    let id
    if (cloud) {
      const auth = db.auth()
      const result = await auth.verifyOtp({ token_hash: data.token, type: data.type })
      id = result.data.user?.id
      requireThat(
        !result.error && id && (await db.one('select 1 from profiles where id=$1 and is_active', [id])),
        invalidLink,
        400,
      )
      const { error } = await auth.updateUser({ password: data.password })
      await auth.signOut()
      requireThat(!error, 'Supabase не принял пароль. Запросите новую ссылку и выберите другой пароль.', 400)
    }
    await db.transaction(async (tx) => {
      if (!cloud) {
        const record = await tx.one(
          "delete from app_sessions s using profiles p where s.user_id=p.id and p.is_active and s.token_hash=$1 and s.expires_at>now() and s.kind='reset' returning s.user_id",
          [hash(data.token)],
        )
        requireThat(record, invalidLink, 400)
        id = record.user_id
        await changeLocalPassword(id, data.password)
      }
      await tx.query('delete from app_sessions where user_id=$1', [id])
      await audit(tx, id, 'Смена пароля', 'Пользователь', id)
    })
    res.clearCookie(cookie, cookieOptions).json(success)
  })
  router.use(async (req, _res, next) => {
    req.user = await currentUser(db, req)
    requireThat(req.user, 'Войдите в кабинет', 401)
    next()
  })
  router.get('/auth/me', (req, res) => res.json(req.user))
}

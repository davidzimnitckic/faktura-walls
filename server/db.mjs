import { mkdir, readFile, readdir } from 'node:fs/promises'
import path from 'node:path'

export const dataDir = path.resolve(process.env.DATA_DIR || '.local')
export const cloud = Boolean(process.env.DATABASE_URL)
export const appUrl = process.env.APP_BASE_URL?.replace(/\/$/, '')
export const bucket = 'wall-photos'

function wrap(run, transaction) {
  const query = async (sql, params = []) => run(sql, params)
  return { query, one: async (...args) => (await query(...args))[0], transaction }
}

async function localMigrations(db) {
  await db.raw.exec(`
    create schema if not exists auth;
    create table if not exists auth.users(id uuid primary key);
    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    do $$begin
      if not exists(select from pg_roles where rolname='anon') then create role anon; end if;
      if not exists(select from pg_roles where rolname='authenticated') then create role authenticated; end if;
    end$$;
    create table if not exists auth.migrations(name text primary key);
  `)
  for (const name of (await readdir('supabase/migrations')).filter((f) => f.endsWith('.sql')).sort()) {
    if (await db.one('select name from auth.migrations where name=$1', [name])) continue
    const script = await readFile(path.join('supabase/migrations', name), 'utf8')
    await db.raw.transaction(async (t) => {
      await t.exec(script)
      await t.query('insert into auth.migrations values($1)', [name])
    })
  }
}

export async function connectDb() {
  if (cloud) {
    for (const key of ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'APP_BASE_URL']) {
      if (!process.env[key]) throw Error('Заполните ' + key)
    }
    if (new URL(appUrl).protocol !== 'https:') throw Error('Для Supabase укажите HTTPS-адрес APP_BASE_URL')
    const { default: postgres } = await import('postgres')
    const { createClient } = await import('@supabase/supabase-js')
    const raw = postgres(process.env.DATABASE_URL, {
      ssl: { rejectUnauthorized: true },
      prepare: false,
      max: 8,
    })
    const wrapper = (sql) =>
      wrap(
        (q, params) => sql.unsafe(q, params),
        (fn) => sql.begin((t) => fn(wrapper(t))),
      )
    const supa = (key) =>
      createClient(process.env.SUPABASE_URL, key, {
        auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      })
    const admin = supa(process.env.SUPABASE_SERVICE_ROLE_KEY)
    return {
      ...wrapper(raw),
      raw,
      admin,
      auth: () => supa(process.env.SUPABASE_ANON_KEY).auth,
      close: async () => {
        await admin.removeAllChannels()
        await raw.end()
      },
    }
  }
  if (process.env.SUPABASE_URL || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY) {
    throw Error('Укажите DATABASE_URL для Supabase или очистите параметры Supabase для локального режима')
  }
  const { PGlite } = await import('@electric-sql/pglite')
  await mkdir(dataDir, { recursive: true, mode: 0o700 })
  const raw = new PGlite(path.join(dataDir, 'pg').replaceAll('\\', '/'))
  const wrapper = (client) =>
    wrap(
      async (q, p) => (await client.query(q, p)).rows,
      (fn) => client.transaction((t) => fn(wrapper(t))),
    )
  const db = { ...wrapper(raw), raw, close: () => raw.close() }
  await localMigrations(db)
  return db
}

export async function audit(db, actor, action, entity, id, metadata = null) {
  await db.query(
    'insert into audit_logs(actor_id,action,entity_type,entity_id,safe_metadata) values($1,$2,$3,$4,$5::text::jsonb)',
    [actor, action, entity, String(id), JSON.stringify(metadata)],
  )
}

export async function setting(db, key) {
  return (await db.one('select value from site_settings where key=$1', [key]))?.value
}

export async function saveSetting(db, key, value, user = null) {
  await db.query(
    `insert into site_settings(key,value,updated_by) values($1,$2::text::jsonb,$3)
    on conflict(key) do update set value=excluded.value,updated_at=now(),updated_by=excluded.updated_by`,
    [key, JSON.stringify(value), user],
  )
}

export function requireThat(condition, message = 'Запись не найдена', status = 404) {
  if (!condition) throw Object.assign(new Error(message), { publicStatus: status })
}

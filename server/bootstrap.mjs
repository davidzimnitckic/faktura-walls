import { z } from 'zod'
import { audit, cloud, connectDb } from './db.mjs'

if (!cloud) throw Error('Для локального запуска мастер создаётся автоматически.')
const address = z.string().email().parse(process.env.BOOTSTRAP_EMAIL).toLowerCase()
const db = await connectDb()
try {
  await db.transaction(async (tx) => {
    await tx.query('lock table public.profiles in share row exclusive mode')
    if (await tx.one("select 1 from public.profiles where is_active")) {
      throw Error('Кабинет мастера уже создан.')
    }
    const user = await tx.one(
      `select id from auth.users where lower(email)=$1 and email_confirmed_at is not null
      and deleted_at is null and (banned_until is null or banned_until<now())`,
      [address],
    )
    if (!user) throw Error('Создайте и подтвердите эту учётную запись в Supabase Auth.')
    await tx.query("insert into public.profiles(id,full_name,email,role) values($1,$2,$3,'master')", [
      user.id,
      process.env.BOOTSTRAP_NAME?.trim() || 'Мастер',
      address,
    ])
    await audit(tx, user.id, 'Создание кабинета мастера', 'Пользователь', user.id)
  })
  console.log('Доступ мастера создан.')
} finally {
  await db.close()
}

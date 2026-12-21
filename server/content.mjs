import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { audit, cloud, requireThat, saveSetting, setting } from './db.mjs'
import { importAsset, withSizes } from './media.mjs'

const uuid = z.string().uuid()
const text = z.string().trim().max(800)
const title = text.min(1).max(200)
const order = z.number().int().min(-1000000).max(1000000).default(0)
const list = z.array(text).max(100)
const base = {
  title,
  slug: z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .max(180),
  sort_order: order,
}
const detailed = {
  ...base,
  description: z.string().trim().max(20000),
  seo_title: text.default(''),
  seo_description: text.default(''),
}
const image = z.object({ id: uuid, alt: text, caption: text.default(''), sort_order: order })
const kinds = {
  categories: {
    table: 'portfolio_categories',
    label: 'Категория',
    schema: z.object({ ...base, is_active: z.boolean() }),
  },
  services: {
    table: 'services',
    label: 'Услуга',
    schema: z.object({
      ...detailed,
      short_description: text,
      benefits: list,
      is_published: z.boolean(),
      image: image.nullable(),
      project_ids: z.array(uuid).max(1000),
    }),
  },
  projects: {
    table: 'portfolio_projects',
    label: 'Проект',
    schema: z.object({
      ...detailed,
      category_id: uuid,
      status: z.enum(['draft', 'published', 'archived']),
      is_featured: z.boolean(),
      images: z.array(image).max(100),
      cover_image_id: uuid.nullable(),
    }),
  },
}
const url = z.union([
  z.literal(''),
  z
    .string()
    .url()
    .max(1000)
    .regex(/^https:\/\//),
])
const settingsSchema = z.object({
  brand: title,
  logo: z.union([z.literal(''), z.string().regex(/^\/media\/[a-zA-Z0-9_-]+\.webp$/)]),
  city: text,
  phone: z.string().regex(/^[\d+\- .()]{0,40}$/),
  email: z.union([z.literal(''), z.string().email().max(254)]),
  hours: text,
  telegram: url,
  whatsapp: url,
  instagram: url,
  cta: title,
  hero_title: title,
  hero_description: text,
  about: z.string().max(10000),
  portfolio_intro: text,
  privacy: z.string().max(100000),
  seo_title: text,
  seo_description: text,
  ratings: z.boolean(),
  benefits: list,
  steps: list,
  sections: z.array(z.enum(['portfolio', 'services', 'about', 'steps', 'reviews', 'contacts'])).max(6),
})
const readSeed = async (name) => JSON.parse(await readFile('data/' + name + '.json', 'utf8'))

async function saveEntry(tx, kind, id, data, create) {
  const values = kinds[kind].schema.parse(data)
  let photos = []
  if (kind === 'projects') {
    photos = values.images
    delete values.images
    requireThat(
      values.status !== 'published' || (photos.length > 0 && photos.every((p) => p.alt)),
      'Добавьте хотя бы одну фотографию',
      400,
    )
    if (!photos.some((p) => p.id === values.cover_image_id)) values.cover_image_id = photos[0]?.id ?? null
  }
  if (kind === 'services') {
    const photo = values.image
    values.image_id = photo?.id ?? null
    values.image_alt = photo?.alt ?? null
    values.image_caption = photo?.caption ?? null
    delete values.image
  }
  const keys = Object.keys(values)
  const params = [id]
  const refs = keys.map((k) => {
    if (Array.isArray(values[k])) return '$' + params.push(JSON.stringify(values[k])) + '::text::jsonb'
    return '$' + params.push(values[k])
  })
  const table = kinds[kind].table
  const row = await tx.one(
    create
      ? `insert into ${table}(id,${keys.join(',')}) values ($1,${refs.join(',')}) returning id`
      : `update ${table} set ${keys.map((k, i) => k + '=' + refs[i]).join(',')}${kind === 'categories' ? '' : ',updated_at=now()'} where id=$1 returning id`,
    params,
  )
  requireThat(row)
  if (kind === 'projects') {
    await tx.query(
      "update portfolio_projects set published_at=case when status='published' then coalesce(published_at,now()) end where id=$1",
      [id],
    )
    if (!create) await tx.query('delete from portfolio_images where project_id=$1', [id])
    for (const p of photos) {
      await tx.query(
        'insert into portfolio_images(project_id,id,alt,caption,sort_order) values($1,$2,$3,$4,$5)',
        [id, p.id, p.alt, p.caption, p.sort_order],
      )
    }
  }
}

export async function provisionContent(db) {
  const rights = !cloud || process.env.PHOTO_RIGHTS_CONFIRMED === 'true'
  const first = !(await setting(db, 'site'))
  const importPhotos = rights && !(await setting(db, 'photos_seeded'))
  if (!first && !importPhotos) return
  const [settings, categories, services, projects] = await Promise.all(
    ['settings', 'categories', 'services', 'projects'].map(readSeed),
  )
  if (importPhotos) {
    const assets = [...projects.flatMap((p) => p.images), ...services.map((s) => s.image).filter(Boolean)]
    for (const photo of new Map(assets.map((p) => [p.id, p])).values()) await importAsset(db, photo)
  }
  await db.transaction(async (tx) => {
    if (first) {
      await saveSetting(tx, 'site', settingsSchema.parse(settings))
      for (const item of categories) await saveEntry(tx, 'categories', item.id, item, true)
    }
    if (importPhotos) {
      for (const p of projects) await saveEntry(tx, 'projects', p.id, p, true)
      await saveSetting(tx, 'photos_seeded', true)
    }
    for (const s of services) {
      if (first)
        await saveEntry(tx, 'services', s.id, rights ? s : { ...s, image: null, project_ids: [] }, true)
      else if (s.image)
        await tx.query(
          `update services set image_id=$1,image_alt=$2,image_caption=$3,project_ids=$4::text::jsonb
        where id=$5 and image_id is null and project_ids='[]'::jsonb`,
          [s.image.id, s.image.alt, s.image.caption, JSON.stringify(s.project_ids), s.id],
        )
    }
  })
}

export async function readSite(db, all = false) {
  const [settings, categories, projects, images, services, reviews] = await Promise.all([
    setting(db, 'site'),
    db.query(
      'select * from portfolio_categories ' + (all ? '' : 'where is_active') + ' order by sort_order,title',
    ),
    db.query(`select p.* from portfolio_projects p join portfolio_categories c on p.category_id=c.id
      ${all ? '' : "where p.status='published' and c.is_active"} order by p.sort_order,p.title`),
    db.query(`select i.*,m.url,m.thumb,m.width,m.height from portfolio_images i join media_assets m on m.id=i.id
      join portfolio_projects p on p.id=i.project_id join portfolio_categories c on p.category_id=c.id
      ${all ? '' : "where p.status='published' and c.is_active"} order by i.sort_order,i.id`),
    db.query(`select s.id,s.title,s.slug,s.description,s.short_description,s.benefits,s.project_ids,s.sort_order,s.is_published,s.seo_title,s.seo_description,
        case when m.id is not null then json_build_object('id',m.id,'url',m.url,'thumb',m.thumb,'width',m.width,'height',m.height,
          'sort_order',0,'alt',s.image_alt,'caption',s.image_caption) end as image
      from services s left join media_assets m on m.id=s.image_id ${all ? '' : 'where s.is_published'} order by s.sort_order,s.title`),
    db.query(
      'select id,author_name,body,rating,status,created_at from reviews ' +
        (all ? '' : "where status='approved'") +
        ' order by created_at desc',
    ),
  ])
  const byId = new Map(projects.map((p) => [p.id, Object.assign(p, { images: [] })]))
  for (const { project_id, ...p } of images) byId.get(project_id)?.images.push(withSizes(p))
  for (const s of services) {
    withSizes(s.image)
    s.project_ids = s.project_ids.filter((id) => byId.has(id))
  }
  return { settings, categories, projects, services, reviews }
}

export function contentRoutes(router, db) {
  router.get('/content', async (_req, res) => res.json(await readSite(db, true)))
  for (const [kind, { table, label }] of Object.entries(kinds)) {
    const route = '/' + kind
    const save = (create) => async (req, res) => {
      const id = create ? randomUUID() : uuid.parse(req.params.id)
      await db.transaction(async (tx) => {
        await saveEntry(tx, kind, id, req.body, create)
        await audit(tx, req.user.id, create ? 'Создание' : 'Редактирование', label, id)
      })
      res.json((await readSite(db, true))[kind].find((x) => x.id === id))
    }
    router.post(route, save(true))
    router.put(route + '/:id', save(false))
    router.delete(route + '/:id', async (req, res) => {
      const id = uuid.parse(req.params.id)
      await db.transaction(async (tx) => {
        requireThat(await tx.one(`delete from ${table} where id=$1 returning id`, [id]))
        if (kind === 'projects')
          await tx.query(
            'update services set project_ids=project_ids - $1::text where project_ids ? $1::text',
            [id],
          )
        await audit(tx, req.user.id, 'Удаление', label, id)
      })
      res.json({ ok: true })
    })
  }
  router.put('/settings', async (req, res) => {
    const patch = settingsSchema
      .pick({ hero_title: true, hero_description: true, about: true, portfolio_intro: true, privacy: true })
      .partial()
      .parse(req.body)
    const settings = await db.transaction(async (tx) => {
      const row = await tx.one("select value from site_settings where key='site' for update")
      const settings = { ...row.value, ...patch }
      await saveSetting(tx, 'site', settings, req.user.id)
      await audit(tx, req.user.id, 'Изменение настроек', 'Сайт', 'site')
      return settings
    })
    res.json(settings)
  })
}

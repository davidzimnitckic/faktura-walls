import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowUpRight,
  ChevronRight,
  FolderOpen,
  Image as ImageIcon,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
} from 'lucide-react'
import type { Category, Project, Service, Site } from '../types'
import { cover } from '../catalog'
import { useAction, useContent, useSession } from './api'
import { cleanup, ImagesEditor } from './media'
import { CheckField, Dialog, Empty, ErrorBox, Field, Head, Loading, Panel, useFlash } from './ui'

const common = { title: '', slug: '', sort_order: 0 }
const details = { ...common, id: '', description: '', seo_title: '', seo_description: '' }
const newProject: Project = {
  ...details,
  status: 'published',
  category_id: '',
  images: [],
  cover_image_id: null,
  is_featured: false,
}
const newService: Service = {
  ...details,
  is_published: true,
  short_description: '',
  benefits: [],
  image: null,
  project_ids: [],
}
const newCategory: Category = { ...common, id: '', is_active: true }
const cyr = 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя'
const latin = [
  'a',
  'b',
  'v',
  'g',
  'd',
  'e',
  'yo',
  'zh',
  'z',
  'i',
  'y',
  'k',
  'l',
  'm',
  'n',
  'o',
  'p',
  'r',
  's',
  't',
  'u',
  'f',
  'h',
  'ts',
  'ch',
  'sh',
  'sch',
  '',
  'y',
  '',
  'e',
  'yu',
  'ya',
]
function slugify(text: string) {
  return text
    .toLowerCase()
    .replace(/[а-яё]/g, (l) => latin[cyr.indexOf(l)])
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}
function address(title: string, entries: { slug: string }[]) {
  const base = slugify(title).slice(0, 170).replace(/-$/, '') || 'item'
  const used = new Set(entries.map((e) => e.slug))
  let slug = base
  for (let n = 2; used.has(slug); n++) slug = base + '-' + n
  return slug
}
function Name({ value, change }: { value: string; change: (title: string) => void }) {
  return (
    <Field wide label="Название">
      <input required value={value} maxLength={200} onChange={(e) => change(e.target.value)} />
    </Field>
  )
}

export function Categories() {
  const { root } = useSession()
  const { data: site, error, refetch } = useContent()
  const save = useAction()
  const [current, edit] = useState<Category>()
  const close = () => {
    if (!save.isPending) {
      edit(undefined)
      save.reset()
    }
  }
  return (
    <>
      <Head title="Категории" back={[root + '/projects', 'Портфолио']}>
        <button className="ca-btn ca-primary" onClick={() => edit(newCategory)}>
          <Plus />
          Добавить категорию
        </button>
      </Head>
      <Panel>
        {error ? (
          <ErrorBox error={error} retry={refetch} />
        ) : !site ? (
          <Loading />
        ) : !site.categories.length ? (
          <Empty title="Нет категорий" />
        ) : (
          site.categories.map((c) => (
            <button key={c.id} className="ca-item" onClick={() => edit(c)}>
              <div>
                {c.title}
                <small>
                  Работ в категории — {site.projects.filter((p) => p.category_id === c.id).length}
                </small>
              </div>
              <Pencil />
            </button>
          ))
        )}
      </Panel>
      {current && (
        <Dialog title={current.id ? 'Изменить категорию' : 'Новая категория'} close={close}>
          <form
            className="ca-stack"
            onSubmit={(e) => {
              e.preventDefault()
              save.mutate(
                {
                  path: '/categories' + (current.id ? '/' + current.id : ''),
                  method: current.id ? 'PUT' : 'POST',
                  data: {
                    ...current,
                    slug: current.slug || address(current.title, site?.categories || []),
                    is_active: true,
                    id: current.id || undefined,
                  },
                  message: 'Категория сохранена',
                },
                { onSuccess: () => edit(undefined) },
              )
            }}
          >
            <Name value={current.title} change={(title) => edit({ ...current, title })} />
            <ErrorBox error={save.error} />
            <div className="ca-tools">
              <button type="submit" className="ca-btn ca-primary" disabled={save.isPending}>
                Сохранить
              </button>
              {current.id && (
                <button
                  className="ca-btn ca-danger"
                  type="button"
                  disabled={save.isPending}
                  onClick={() => {
                    if (window.confirm('Удалить категорию «' + current.title + '»?'))
                      save.mutate(
                        { path: '/categories/' + current.id, method: 'DELETE', message: 'Категория удалена' },
                        { onSuccess: () => edit(undefined) },
                      )
                  }}
                >
                  <Trash2 />
                  Удалить
                </button>
              )}
            </div>
          </form>
        </Dialog>
      )}
    </>
  )
}

type Mode = { services?: boolean }
export function Catalog({ services }: Mode) {
  const { root } = useSession()
  const { data: site, error, refetch } = useContent()
  const [q, search] = useState('')
  const base = root + (services ? '/services' : '/projects')
  const rows = (services ? site?.services : site?.projects)
    ?.map((p) => {
      const category = 'category_id' in p ? site?.categories.find((c) => c.id === p.category_id) : null
      const image = 'image' in p ? p.image : cover(p)
      return { p, category, image }
    })
    .filter(({ p, category }) =>
      (p.title + ' ' + p.slug + ' ' + (category?.title || '')).toLowerCase().includes(q.trim().toLowerCase()),
    )
  return (
    <>
      <Head title={services ? 'Услуги' : 'Портфолио'}>
        {!services && (
          <Link className="ca-btn" to={base + '/categories'}>
            <FolderOpen />
            Категории
          </Link>
        )}
        <Link to={base + '/new'} className="ca-btn ca-primary">
          <Plus />
          {services ? 'Добавить услугу' : 'Добавить работу'}
        </Link>
      </Head>
      <Panel>
        <div className="ca-body ca-filters">
          <span className="ca-input-icon ca-search">
            <Search />
            <input
              placeholder="Поиск по названию"
              aria-label="Поиск"
              type="search"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
          </span>
        </div>
        {error ? (
          <ErrorBox error={error} retry={refetch} />
        ) : !rows ? (
          <Loading />
        ) : !rows.length ? (
          <Empty title="Ничего не найдено" />
        ) : (
          rows.map(({ p, category, image }) => (
            <Link className="ca-item ca-catalog" key={p.id} to={base + '/' + p.id}>
              {image ? (
                <img src={image.thumb || image.url} alt="" loading="lazy" />
              ) : (
                <span className="ca-no-image">
                  <ImageIcon />
                </span>
              )}
              <div>
                <strong>{p.title}</strong>
                <small>
                  {category?.title || ('short_description' in p ? p.short_description : '')}
                  {'is_featured' in p && p.is_featured ? ' · Избранное' : ''}
                </small>
              </div>
              <ChevronRight />
            </Link>
          ))
        )}
      </Panel>
    </>
  )
}
type Entry = Project | Service
function photos(item: Entry) {
  return 'images' in item ? item.images : item.image ? [item.image] : []
}
function EditorForm({ initial, site }: { initial: Entry; site: Site }) {
  const { root } = useSession()
  const [data, set] = useState(initial)
  const [busy, setBusy] = useState(false)
  const save = useAction()
  const flash = useFlash()
  const navigate = useNavigate()
  const service = 'image' in data
  const path = service ? '/services' : '/projects'
  const existing = !!data.id
  const title = existing ? 'Редактирование' : service ? 'Новая услуга' : 'Новая работа'
  const visible =
    'is_published' in initial
      ? initial.is_published
      : initial.status === 'published' &&
        site.categories.some((c) => c.id === initial.category_id && c.is_active)
  const apply = (remove = false) => {
    if (remove && !window.confirm('Удалить «' + initial.title + '»? Это действие нельзя отменить.')) return
    if (!remove && 'images' in data && !data.images.length)
      return flash('Добавьте хотя бы одну фотографию', true)
    const saved = remove ? [] : photos(data)
    const unused = photos(initial).filter((p) => !saved.some((x) => x.id === p.id))
    void save
      .mutateAsync({
        path: path + (existing ? '/' + initial.id : ''),
        method: remove ? 'DELETE' : existing ? 'PUT' : 'POST',
        data: remove
          ? undefined
          : {
              ...data,
              slug: initial.slug || address(data.title, service ? site.services : site.projects),
              ...('images' in data
                ? {
                    status: 'published',
                    images: data.images.map((p) => ({
                      ...p,
                      alt: p.alt.trim() || p.caption.trim() || data.title,
                    })),
                  }
                : {
                    is_published: true,
                    image: data.image
                      ? {
                          ...data.image,
                          alt: data.image.alt.trim() || data.image.caption.trim() || data.title,
                        }
                      : null,
                  }),
              id: initial.id || undefined,
              ...('benefits' in data ? { benefits: data.benefits.map((b) => b.trim()).filter(Boolean) } : {}),
            },
      })
      .then(
        async () => {
          const note = await cleanup(unused)
          flash((remove ? 'Удалено' : 'Сохранено') + (note ? '. ' + note : ''), !!note)
          navigate(root + path, { replace: true })
        },
        () => {
          /* The mutation error is rendered beside the save button. */
        },
      )
  }
  return (
    <>
      <Head
        title={title}
        note="После сохранения изменения сразу появятся на сайте."
        back={[root + path, service ? 'Услуги' : 'Портфолио']}
      >
        {existing && visible && (
          <a
            className="ca-btn"
            href={(service ? '/services/' : '/portfolio/') + initial.slug}
            target="_blank"
            rel="noreferrer"
          >
            Открыть на сайте
            <ArrowUpRight />
          </a>
        )}
      </Head>
      <form
        className="ca-stack ca-editor"
        onSubmit={(e) => {
          e.preventDefault()
          apply()
        }}
      >
        <div className="ca-pair">
          <div className="ca-stack">
            <Panel title="Основное">
              <div className="ca-body ca-grid-fields">
                <Name value={data.title} change={(title) => set({ ...data, title })} />
                {'status' in data ? (
                  <>
                    {!site.categories.some((c) => c.is_active) && (
                      <Link className="ca-link" to={root + '/projects/categories'}>
                        Добавьте или сохраните категорию
                      </Link>
                    )}
                    <Field label="Категория">
                      <select
                        value={data.category_id}
                        onChange={(e) => set({ ...data, category_id: e.target.value })}
                        required
                      >
                        <option value="">Выберите категорию</option>
                        {site.categories
                          .filter((c) => c.is_active)
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.title}
                            </option>
                          ))}
                      </select>
                    </Field>
                    <CheckField
                      checked={data.is_featured}
                      onChange={(e) => set({ ...data, is_featured: e.target.checked })}
                    >
                      В избранное на главной
                    </CheckField>
                  </>
                ) : (
                  <>
                    <Field wide label="Краткое описание">
                      <textarea
                        rows={3}
                        value={data.short_description}
                        maxLength={800}
                        onChange={(e) => set({ ...data, short_description: e.target.value })}
                      />
                    </Field>
                  </>
                )}
                <Field wide label="Описание">
                  <textarea
                    rows={service ? 5 : 3}
                    value={data.description}
                    maxLength={20000}
                    onChange={(e) => set({ ...data, description: e.target.value })}
                  />
                </Field>
                {'benefits' in data && (
                  <Field wide label="Преимущества" hint="Каждое с новой строки">
                    <textarea
                      rows={4}
                      value={data.benefits.join('\n')}
                      onChange={(e) => set({ ...data, benefits: e.target.value.split('\n') })}
                    />
                  </Field>
                )}
              </div>
            </Panel>
          </div>
          <div className="ca-stack">
            <Panel title={service ? 'Обложка' : 'Галерея'}>
              <div className="ca-body">
                <ImagesEditor
                  multiple={!service}
                  images={photos(data)}
                  cover={'images' in data ? data.cover_image_id : null}
                  setBusy={setBusy}
                  onChange={(images, id) =>
                    set(
                      'images' in data
                        ? { ...data, images, cover_image_id: id }
                        : { ...data, image: images[0] ?? null },
                    )
                  }
                  onFile={(p) =>
                    set((prev) =>
                      'images' in prev
                        ? {
                            ...prev,
                            images: [...prev.images, { ...p, sort_order: prev.images.length + 1 }],
                            cover_image_id: prev.cover_image_id || p.id,
                          }
                        : { ...prev, image: p },
                    )
                  }
                />
              </div>
            </Panel>
            {'project_ids' in data && (
              <details className="ca-panel ca-collapse">
                <summary>Примеры работ</summary>
                <div className="ca-body ca-stack">
                  {site.projects.length ? (
                    site.projects.map((p) => (
                      <CheckField
                        key={p.id}
                        checked={data.project_ids.includes(p.id)}
                        onChange={(e) =>
                          set({
                            ...data,
                            project_ids: e.target.checked
                              ? [...data.project_ids, p.id]
                              : data.project_ids.filter((id) => id !== p.id),
                          })
                        }
                      >
                        {p.title}
                      </CheckField>
                    ))
                  ) : (
                    <small>Сначала добавьте проекты в портфолио.</small>
                  )}
                </div>
              </details>
            )}
          </div>
        </div>
        <div className="ca-dock">
          <ErrorBox error={save.error} />
          <div className="ca-tools">
            <button type="submit" className="ca-btn ca-primary" disabled={busy || save.isPending}>
              <Save />
              Сохранить
            </button>
            <Link className="ca-btn" to={root + path}>
              Отмена
            </Link>
            {existing && (
              <button
                className="ca-btn ca-danger"
                type="button"
                disabled={save.isPending || busy}
                onClick={() => apply(true)}
              >
                <Trash2 />
                Удалить
              </button>
            )}
          </div>
        </div>
      </form>
    </>
  )
}

export function Editor({ services }: Mode) {
  const { data: site, error, refetch } = useContent()
  const { id } = useParams()
  if (!site) return error ? <ErrorBox error={error} retry={refetch} /> : <Loading />
  const initial =
    id === 'new'
      ? services
        ? newService
        : newProject
      : (services ? site.services : site.projects).find((p) => p.id === id)
  if (!initial) return <Empty title="Запись не найдена" />
  return <EditorForm key={id} initial={initial} site={site} />
}

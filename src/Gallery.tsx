import { lazy, useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Maximize2 } from 'lucide-react'
import type { Photo, Project, Site } from './types'
import { cover, featured, n2 } from './catalog'
import { observeEntrances } from './studioMotion'

export function Picture({
  photo,
  priority = false,
  sizes = '(max-width: 760px) 90vw, (min-width: 1790px) 910px, 51vw',
}: {
  photo?: Photo | null
  priority?: boolean
  sizes?: string
}) {
  if (!photo) return null
  const sources = [...(photo.widths ?? []), photo.width]
  if (photo.thumb && photo.width > 640) sources.push(640)
  const srcSet = sources
    .sort((a, b) => a - b)
    .map((w) => {
      const url = w === photo.width ? photo.url : w === 640 ? photo.thumb : photo.url + '?w=' + w
      return url + ' ' + w + 'w'
    })
    .join(', ')
  return (
    <img
      src={photo.url}
      alt={photo.alt}
      width={photo.width}
      height={photo.height}
      srcSet={sources.length > 1 ? srcSet : undefined}
      sizes={sizes}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
    />
  )
}

function useSwipe(change: (d: number) => void) {
  const pos = useRef<number[]>([])
  return {
    onTouchStart(e: React.TouchEvent) {
      pos.current = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : []
    },
    onTouchEnd(e: React.TouchEvent) {
      if (!pos.current.length) return
      const dx = e.changedTouches[0].clientX - pos.current[0],
        dy = e.changedTouches[0].clientY - pos.current[1]
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.6) change(dx < 0 ? 1 : -1)
      pos.current = []
    },
  }
}

function Arrows({ move }: { move: (by: number) => void }) {
  return (
    <div className="arrows">
      <button className="round" aria-label="Предыдущая фотография" onClick={() => move(-1)}>
        <ArrowLeft />
      </button>
      <button className="round" aria-label="Следующая фотография" onClick={() => move(1)}>
        <ArrowRight />
      </button>
    </div>
  )
}

export const Viewer = lazy(() => import('./Viewer'))

// The previous layer stays mounted until the new photo has loaded, even on a fast series of swipes.
type Slide = { index: number; previous: number | null; ready: boolean; backwards: boolean }
const initialSlide = (index: number): Slide => ({ index, previous: null, ready: true, backwards: false })

function Surface({ project }: { project: Project }) {
  const photo = cover(project)
  return (
    <span className={'surface' + (photo?.url === '/media/svetlyy-relef.webp' ? ' roses' : '')}>
      <Picture
        photo={photo}
        priority
        sizes={
          photo && photo.width > photo.height
            ? '(max-width: 760px) 155vw, (min-width: 1790px) 1440px, 85vw'
            : '(max-width: 760px) 100vw, (min-width: 1790px) 960px, 53vw'
        }
      />
    </span>
  )
}

function SignatureSeal() {
  return (
    <a className="atelier-seal" href="#about" aria-label="Узнать о мастере">
      <svg viewBox="0 0 124 124" aria-hidden="true">
        <defs>
          <path id="seal-top" d="M 15,62 a 47,47 0 1,1 94,0" />
          <path id="seal-bottom" d="M 8,62 a 54,54 0 1,0 108,0" />
        </defs>
        <circle cx="62" cy="62" r="60.8" />
        <g className="seal-lettering">
          <text textAnchor="middle">
            <textPath href="#seal-top" startOffset="50%" textLength="127">
              РУЧНАЯ РАБОТА
            </textPath>
          </text>
          <text textAnchor="middle">
            <textPath href="#seal-bottom" startOffset="50%" textLength="95">
              О МАСТЕРЕ
            </textPath>
          </text>
          <path d="M12 63l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5zM112 63l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z" />
        </g>
        <g className="sprig" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
          <path d="M43 91Q56 74 66 54L75 43M57 71Q63 67 73 66M51 79L48 67M64 59Q63 51 59 45" />
          <path d="M73 46Q75 33 90 28Q87 42 73 46ZM62 53Q50 44 55 31Q65 39 62 53Z" />
          <path d="M66 56Q76 45 93 47Q80 60 66 56ZM62 67Q80 59 90 69Q76 73 62 67Z" />
          <path d="M50 76Q37 68 39 50Q51 56 50 76ZM49 82Q63 71 75 82Q65 88 49 82Z" />
          <path d="M51 78L41 56M64 67L84 68M67 56L87 49M74 45L86 33M56 36L62 52M50 82L69 81" opacity=".65" />
          <ellipse cx="57" cy="60" rx="3.3" ry="5.3" fill="currentColor" transform="rotate(-20 57 60)" />
          <ellipse cx="42" cy="79" rx="3" ry="4.7" fill="currentColor" transform="rotate(-57 42 79)" />
        </g>
      </svg>
    </a>
  )
}

export function Hero({ site }: { site: Site }) {
  const projects = featured(site)
  const s = site.settings
  const [{ index, previous, ready, backwards }, setSlide] = useState(() => initialSlide(0))
  const [view, setView] = useState(false)
  const current = projects[index]
  const move = (by: number) =>
    setSlide((old) => {
      const next = (old.index + by + projects.length) % projects.length
      if (next === old.index) return old
      const previous = old.ready ? old.index : old.previous
      // Going straight back reuses the already loaded DOM node, so there is no second load event.
      return next === previous
        ? initialSlide(next)
        : { index: next, previous, ready: next === old.previous, backwards: by < 0 }
    })
  const swipe = useSwipe(move)
  const [first, ...rest] = s.hero_title.split('\n')
  return (
    <section className={'hero atelier-hero' + (!current ? ' quiet' : '')} aria-label="Декоративная отделка">
      <div className="hero-text">
        <svg className="contours" viewBox="0 0 400 400" fill="none" aria-hidden="true">
          {Array.from({ length: 13 }, (_, i) => (
            <path
              key={i}
              pathLength="1"
              d={`M${18 + i * 14} 410 C${40 + i * 13} ${284 + i * 12} ${332 - i * 5} ${292 + i * 12} 410 ${8 + i * 26}`}
            />
          ))}
        </svg>
        <div className="hero-lead">
          <div className="kicker">
            <i />
            Частный мастер{s.city ? ' · ' + s.city : ''}
          </div>
          <h1>
            <span className="headline-mask">
              <span>{first}</span>
            </span>{' '}
            {rest.length > 0 && (
              <em className="headline-mask">
                <span>{rest.join(' ')}</span>
              </em>
            )}
          </h1>
          <p>{s.hero_description}</p>
          <div className="actions">
            <a className="solid" href="/portfolio">
              Смотреть работы <ArrowUpRight />
            </a>
            <a className="ink-link" href="/contacts#request">
              Оставить заявку
            </a>
          </div>
        </div>
        {projects.length > 1 && (
          <div className="palette-row">
            <div className="samples" role="group" aria-label="Выбрать фактуру">
              {projects.map((p, i) => (
                <button
                  key={p.id}
                  onClick={() => move(i - index)}
                  aria-pressed={i === index}
                  aria-label={p.title}
                >
                  <img
                    alt=""
                    width="144"
                    height="144"
                    src={cover(p)?.thumb + '?swatch=1'}
                    fetchPriority="low"
                  />
                  <span className="sample-name" data-caption={p.title} aria-hidden="true" />
                </button>
              ))}
            </div>
            {s.sections.includes('portfolio') && (
              <a href="#works" className="explore" aria-label="К избранным работам">
                <ArrowDown />
              </a>
            )}
          </div>
        )}
      </div>
      {current && (
        <div className="portal">
          <svg
            className="tracing"
            viewBox="0 0 600 700"
            fill="none"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path pathLength="1" vectorEffect="non-scaling-stroke" d="M2 700V302A298 300 0 0 1 598 302V700" />
          </svg>
          <div className="hero-art" data-backwards={backwards} {...swipe}>
            <button className="hero-img" aria-label="Рассмотреть фактуру" onClick={() => setView(true)}>
              <span className="hero-depth">
                {previous !== null && (
                  <span key={projects[previous].id} className="frame" aria-hidden="true">
                    <Surface project={projects[previous]} />
                  </span>
                )}
                <span
                  key={current.id}
                  className={'frame' + (previous === null ? '' : ready ? ' entering' : ' loading')}
                  onLoad={() =>
                    setSlide((old) => (old.index === index && !old.ready ? { ...old, ready: true } : old))
                  }
                  onError={() => previous !== null && setSlide(initialSlide(previous))}
                >
                  <Surface project={current} />
                </span>
              </span>
              <span className="expand">
                <Maximize2 size={20} />
              </span>
            </button>
            <div className="slide-controls">
              <div className="slide-label" aria-live="polite">
                <div className="index">
                  <b key={current.id}>{n2(index + 1)}</b>
                  <i>
                    <span style={{ transform: 'scaleX(' + (index + 1) / projects.length + ')' }} />
                  </i>
                  <span>{n2(projects.length)}</span>
                </div>
                <a href={'/portfolio/' + current.slug}>
                  <span key={current.id}>{current.title}</span> <ArrowUpRight size={18} />
                </a>
              </div>
              {projects.length > 1 && <Arrows move={move} />}
            </div>
          </div>
          {s.sections.includes('about') && <SignatureSeal />}
        </div>
      )}
      {view && <Viewer close={() => setView(false)} start={index} images={projects.map((p) => cover(p)!)} />}
    </section>
  )
}

export function ProjectGrid({
  site,
  items,
  above = false,
}: {
  site: Site
  items: Project[]
  above?: boolean
}) {
  const [preview, set] = useState<number | null>(null)
  const grid = useRef<HTMLDivElement>(null)
  useEffect(() => observeEntrances(grid.current!, '.work'), [])
  const photos = items.flatMap((p) => p.images)
  return (
    <>
      <div className="works" ref={grid}>
        {items.map((p, i) => {
          const c = cover(p)
          return (
            <article className="work" key={p.id}>
              <div className="work-image">
                <a href={'/portfolio/' + p.slug} aria-label={'Открыть проект «' + p.title + '»'}>
                  <Picture
                    photo={c}
                    priority={above && i < 2}
                    sizes={c && c.width > c.height ? '(max-width: 760px) 145vw, 67vw' : undefined}
                  />
                </a>
                {c && (
                  <button
                    className="photo-zoom"
                    onClick={() => set(photos.indexOf(c))}
                    aria-label={'Увеличить фото «' + p.title + '»'}
                  >
                    <Maximize2 size={16} aria-hidden="true" />
                  </button>
                )}
              </div>
              <a className="work-name" href={'/portfolio/' + p.slug}>
                <div>
                  <div className="kicker">{site.categories.find((c) => c.id === p.category_id)?.title}</div>
                  <h3>{p.title}</h3>
                </div>
                <ArrowUpRight />
              </a>
              {above && <p>{p.description}</p>}
            </article>
          )
        })}
      </div>
      {preview !== null && <Viewer start={preview} images={photos} close={() => set(null)} />}
    </>
  )
}

export function Portfolio({ site, category }: { site: Site; category?: string | null }) {
  const cats = site.categories.filter((c) => site.projects.some((p) => p.category_id === c.id))
  const [filter, set] = useState(() => cats.find((c) => c.slug === category)?.id ?? '')
  function choose(id: string) {
    set(id)
    if (location.pathname !== '/portfolio') return
    const url = new URL(location.href)
    const slug = cats.find((c) => c.id === id)?.slug
    if (slug) url.searchParams.set('category', slug)
    else url.searchParams.delete('category')
    history.replaceState(history.state, '', url)
  }
  const items = site.projects.filter((p) => !filter || p.category_id === filter)
  return (
    <>
      <div className="section-top">
        <h1>Портфолио</h1>
        <p>{site.settings.portfolio_intro}</p>
      </div>
      {!!cats.length && (
        <div className="filters" aria-label="Категории портфолио">
          {[{ id: '', title: 'Все работы' }, ...cats].map((c) => (
            <button key={c.id} aria-pressed={filter === c.id} onClick={() => choose(c.id)}>
              {c.title}
              <sup>
                {n2(c.id ? site.projects.filter((p) => p.category_id === c.id).length : site.projects.length)}
              </sup>
            </button>
          ))}
        </div>
      )}
      {!items.length && <p>Новые работы появятся после публикации.</p>}
      <ProjectGrid key={filter} site={site} items={items} above />
    </>
  )
}

export function ProjectPage({ site, p }: { site: Site; p: Project }) {
  const [view, set] = useState<number | null>(null)
  const next = site.projects[(site.projects.indexOf(p) + 1) % site.projects.length]
  const pics = [...p.images].sort(
    (a, b) => Number(b.id === p.cover_image_id) - Number(a.id === p.cover_image_id),
  )
  return (
    <>
      <div className="detail">
        <div>
          <div className="kicker">
            <i />
            {site.categories.find((c) => c.id === p.category_id)?.title}
          </div>
          <h1>{p.title}</h1>
          <p className="prose-copy">{p.description}</p>
          <a className="solid" href={'/contacts?project=' + p.slug}>
            {site.settings.cta}
            <ArrowUpRight />
          </a>
        </div>
        <div>
          {pics.map((photo, i) => (
            <figure key={photo.id}>
              <button className="photo-open" onClick={() => set(i)} aria-label={'Увеличить фото ' + (i + 1)}>
                <Picture photo={photo} priority={i === 0} />
                <span className="photo-zoom">
                  <Maximize2 size={16} aria-hidden="true" />
                </span>
              </button>
              <figcaption>{photo.caption}</figcaption>
            </figure>
          ))}
        </div>
      </div>
      <div className="next-work">
        <a className="ink-link" href="/portfolio">
          <ArrowLeft />
          Все работы
        </a>
        {next && next !== p && (
          <a href={'/portfolio/' + next.slug}>
            {next.title} <ArrowRight />
          </a>
        )}
      </div>
      {view !== null && <Viewer images={pics} start={view} close={() => set(null)} />}
    </>
  )
}

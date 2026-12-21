import { Fragment, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ArrowLeft, ArrowUpRight, ArrowUp, Plus } from 'lucide-react'
import type { Service, Settings, Site } from './types'
import { cover, featured, n2, pageInfo, titles } from './catalog'
import { Hero, ProjectGrid, Picture, Portfolio, ProjectPage } from './Gallery'
import { Contacts, Reviews } from './Forms'
import { Header, Brand } from './StudioHeader'
import { useStudioMotion } from './studioMotion'

function Footer({ settings: s }: { settings: Settings }) {
  return (
    <footer className="foot edge studio-foot">
      <div className="foot-main">
        <Brand settings={s} />
        <nav aria-label="Разделы сайта">
          <a href="/portfolio">Портфолио</a>
          <a href="/services">Услуги</a>
          {s.sections.includes('about') && <a href="/#about">О мастере</a>}
          <a href="/contacts">Контакты</a>
        </nav>
        <a className="round" href="#top" aria-label="Наверх">
          <ArrowUp />
        </a>
      </div>
      <div className="foot-base">
        <span>© {s.brand}</span>
        <a href="/privacy">Политика конфиденциальности</a>
        <a href="/login">Вход для мастера</a>
      </div>
    </footer>
  )
}

function ServiceBook({ services }: { services: Service[] }) {
  const [sample, show] = useState(0)
  const active = services[sample]
  return (
    <section className="service-section section edge">
      <div className="section-top">
        <h2>
          Услуги <em>мастера</em>
        </h2>
        <a className="ink-link" href="/services">
          Все услуги <ArrowUpRight />
        </a>
      </div>
      <div className={'service-book' + (services.some((s) => s.image) ? '' : ' text-only')}>
        <figure className="service-print">
          <div className="sample-window">
            {services.map(
              (s, i) =>
                s.image && (
                  <span key={s.id} aria-hidden={sample !== i} className={sample === i ? 'current-print' : ''}>
                    <Picture photo={s.image} sizes="(max-width:760px) 1px, 40vw" />
                  </span>
                ),
            )}
            {!active.image && <div className="print-title">{active.title}</div>}
          </div>
          <figcaption>
            <span>
              {n2(sample + 1)} / {n2(services.length)}
            </span>
            <i />
            {active.image?.caption || active.title}
          </figcaption>
        </figure>
        <div className="service-notes">
          {services.map((s, i) => (
            <details
              key={s.id}
              name="finish"
              open={i === 0}
              onToggle={(event) => {
                if (!event.currentTarget.open) return
                show(i)
                const summary = event.currentTarget.querySelector('summary')!
                const bar = document.querySelector('.studio-header')
                if (
                  summary.matches(':focus') &&
                  summary.getBoundingClientRect().top < (bar?.clientHeight ?? 0)
                ) {
                  summary.scrollIntoView({ block: 'start' })
                }
              }}
            >
              <summary>
                <span>{n2(i + 1)}</span>
                <h3>{s.title}</h3>
                <Plus aria-hidden="true" />
              </summary>
              <div className="service-note">
                {s.image && (
                  <div className="note-print">
                    <Picture photo={s.image} sizes="(max-width:760px) 85vw, 1px" />
                  </div>
                )}
                <p>{s.short_description}</p>
                {s.benefits.length > 0 && (
                  <ul>
                    {s.benefits.map((benefit, k) => (
                      <li key={k}>{benefit}</li>
                    ))}
                  </ul>
                )}
                <a className="ink-link" href={'/services/' + s.slug}>
                  Подробнее об услуге <ArrowUpRight />
                </a>
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}

function Services({ site, home = false }: { site: Site; home?: boolean }) {
  if (home && site.services.length) return <ServiceBook services={site.services} />
  return (
    <section className={home ? 'service-section section edge' : ''}>
      <div className="section-top">
        {home ? <h2>Услуги</h2> : <h1>Услуги</h1>}
        {home ? (
          <a className="ink-link" href="/services">
            Все услуги
            <ArrowUpRight />
          </a>
        ) : (
          <p>
            Стоимость зависит от состояния стен, площади и выбранного покрытия. Обсудим детали перед началом
            работ.
          </p>
        )}
      </div>
      {site.services.map((s, i) => (
        <a href={'/services/' + s.slug} className="service" key={s.id}>
          <span>{n2(i + 1)}</span>
          <div>
            <Picture photo={s.image} priority={!home && i < 2} sizes="160px" />
          </div>
          <h3>{s.title}</h3>
          <p>{s.short_description}</p>
          <ArrowUpRight />
        </a>
      ))}
      {!site.services.length && (
        <a className="ink-link" href="/contacts">
          Уточнить перечень услуг <ArrowUpRight />
        </a>
      )}
    </section>
  )
}

function Details({ svc, site }: { svc: Service; site: Site }) {
  const items = site.projects.filter((p) => svc.project_ids.includes(p.id))
  return (
    <>
      <div className="detail service-detail">
        <div>
          <h1>{svc.title}</h1>
          <p>{svc.short_description}</p>
          <a className="solid" href={'/contacts?service=' + svc.slug}>
            Оставить заявку <ArrowUpRight />
          </a>
        </div>
        <Picture photo={svc.image} priority />
      </div>
      <div className="service-copy">
        <div>
          <h2>О работе</h2>
          <p className="prose-copy">{svc.description}</p>
          <p>Рассчитаю стоимость после обсуждения площади и состояния стен.</p>
        </div>
        {!!svc.benefits.length && (
          <div>
            {svc.benefits.map((v, i) => (
              <div className="list-item" key={i}>
                <span>{n2(i + 1)}</span>
                {v}
              </div>
            ))}
          </div>
        )}
      </div>
      {items.length > 0 && (
        <>
          <h2 className="mb-10">Примеры отделки</h2>
          <ProjectGrid items={items} site={site} />
        </>
      )}
    </>
  )
}

// Drawings for the editable process, kept separate from the numbered benefits.
const toolSketches = [
  'M8 9h36v24H23L13 42v-9H8z M16 17h20m-20 7h12 M44 20h11v24h-6v8l-11-8H25v-6',
  'M10 47V6h15v41a7.5 7.5 0 0 1-15 0Zm0-29h15M10 29h15M25 25 39 11l11 11-27 28m7-30 11 11M32 41h24v14H17 M45 41v14 M19 47a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  'M7 12h48v10H7z M9 22l16 16h12l16-16 M24 38h14v4H24z M27 42v11q4 5 8 0V42 M13 16h24 M24 29h13',
  'M8 9h37v15H8z M12 9v15m29-15v15 M45 16h8v13l-26 4v7 M23 40h8v14q-4 4-8 0z M15 29v8m5-8v4',
]
function Numbered({ items, folded = false }: { items: string[]; folded?: boolean }) {
  return (
    <ol className={folded ? 'foldout' : 'process'}>
      {items.map((str, i) => {
        const [title, desc] = str.split('|')
        return (
          <li key={i}>
            <span>{n2(i + 1)}</span>
            {folded && toolSketches[i] && (
              <svg
                viewBox="0 0 62 62"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path pathLength="1" d={toolSketches[i]} />
              </svg>
            )}
            <h3>{title}</h3>
            <p>{desc}</p>
          </li>
        )
      })}
    </ol>
  )
}

function Home({ site }: { site: Site }) {
  const s = site.settings,
    selected = featured(site)
  const sections: Record<string, React.ReactNode> = {
    portfolio: !!selected.length && (
      <section className="section edge selected" id="works">
        <div className="section-top">
          <div>
            <h2>
              Избранные <em>работы</em>
            </h2>
            <p className="works-intro">Общие планы и детали покрытий при разном свете.</p>
          </div>
          <a className="ink-link" href="/portfolio">
            Все работы <ArrowUpRight />
          </a>
        </div>
        <ProjectGrid site={site} items={selected.slice(1, 5).length ? selected.slice(1, 5) : selected} />
      </section>
    ),
    services: <Services site={site} home />,
    about: (
      <section className="about section edge" id="about">
        <div className="about-head">
          {selected.length > 0 && (
            <div className="studio-portrait">
              <Picture photo={cover(selected[5] || selected[1] || selected[0])} />
            </div>
          )}
          <div>
            <div className="kicker">
              <i />О мастере
            </div>
            <h2>
              Работа <em>вручную</em>
            </h2>
            <p className="prose-copy">{s.about}</p>
            <a className="ink-link" href="/contacts">
              {s.cta}
              <ArrowUpRight />
            </a>
          </div>
        </div>
        <Numbered items={s.benefits} />
      </section>
    ),
    steps: (
      <section className="steps section edge">
        <svg className="step-lines" aria-hidden="true" fill="none" viewBox="0 0 640 240">
          {Array.from({ length: 14 }, (_, i) => (
            <path
              key={i}
              pathLength="1"
              d={`M${18 + i * 18} -4 C${135 + i * 14} ${294 - i * 13} ${361 + i * 9} ${-89 + i * 13} 646 ${212 - i * 14}`}
            />
          ))}
        </svg>
        <h2>
          Этапы <em>работы</em>
        </h2>
        <Numbered items={s.steps} folded />
      </section>
    ),
    reviews: <Reviews site={site} home />,
    contacts: <Contacts site={site} home />,
  }
  return (
    <>
      <Hero site={site} />
      {[...new Set(s.sections)].map((key) => (
        <Fragment key={key}>{sections[key]}</Fragment>
      ))}
    </>
  )
}
export function PublicSite({ site }: { site: Site }) {
  const { pathname: path, search } = useLocation()
  const { p, svc, exists } = pageInfo(site, path)
  const parent = p ? '/portfolio' : svc ? '/services' : null
  useStudioMotion(path)
  return (
    <div className="studio" id="top">
      <div className="reading-line" aria-hidden="true" />
      <a className="skip" href="#main">
        К содержанию
      </a>
      <Header site={site} path={path} />
      <main id="main">
        {path === '/' ? (
          <Home site={site} />
        ) : (
          <div className="interior edge">
            {exists && (
              <nav aria-label="Хлебные крошки" className="crumbs">
                <a href="/">Главная</a>
                {parent && (
                  <>
                    <span>/</span>
                    <a href={parent}>{titles[parent]}</a>
                  </>
                )}
                <span>/</span>
                {p?.title || svc?.title || titles[path]}
              </nav>
            )}
            {path === '/portfolio' && (
              <Portfolio site={site} category={new URLSearchParams(search).get('category')} />
            )}
            {path === '/services' && <Services site={site} />}
            {p && <ProjectPage site={site} p={p} />}
            {svc && <Details site={site} svc={svc} />}
            {path === '/contacts' && <Contacts site={site} />}
            {path === '/reviews' && <Reviews site={site} />}
            {path === '/privacy' && (
              <div className="policy">
                <h1>{titles[path]}</h1>
                <p className="prose-copy">{site.settings.privacy}</p>
              </div>
            )}
            {!exists && (
              <div className="missing">
                <div className="kicker">404</div>
                <h1>Страница не найдена</h1>
                <a className="solid" href="/">
                  <ArrowLeft />
                  На главную
                </a>
              </div>
            )}
          </div>
        )}
      </main>
      <Footer settings={site.settings} />
    </div>
  )
}

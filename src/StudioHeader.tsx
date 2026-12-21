import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowUpRight, MoonStar, Sun } from 'lucide-react'
import { n2, tel } from './catalog'
import type { Settings, Site } from './types'
import './StudioHeader.css'
import './Evening.css'

const arches = [
  'M3 51V26a23 23 0 0 1 46 0v25H3Z',
  'M7.6 51V26a18.4 18.4 0 0 1 36.8 0v25',
  'M12.2 51V26a13.8 13.8 0 0 1 27.6 0v25',
  'M16.8 51V26a9.2 9.2 0 0 1 18.4 0v25',
  'M21.4 51V26a4.6 4.6 0 0 1 9.2 0v25',
  'M26 26v25',
]

function Mark({ imprint = false }: { imprint?: boolean }) {
  return (
    <svg
      className={imprint ? 'menu-imprint' : 'studio-mark'}
      aria-hidden="true"
      viewBox={imprint ? '0 0 52 34' : '0 0 52 54'}
      width="52"
      height={imprint ? 34 : 54}
      fill="none"
      stroke="#525841"
      strokeWidth={imprint ? 0.22 : 1.7}
    >
      {arches.map((d, index) => (
        <path key={d} d={d} pathLength={1} style={{ animationDelay: index * 64 + 'ms' }} />
      ))}
      {!imprint && <path d="M3 51 49 25v26Z" fill="#525841" strokeLinejoin="round" />}
    </svg>
  )
}

export function Brand({ settings: s }: { settings: Settings }) {
  return (
    <a className="brand" href="/" aria-label={s.brand + ' — главная'}>
      {s.logo ? <img alt="" width="43" height="45" src={s.logo} /> : <Mark />}
      <span>{s.brand}</span>
    </a>
  )
}

// Both labels render identically on the server and client. The active palette selects the visible one.
function AppearanceSwitch() {
  return (
    <button className="appearance-switch" type="button" title="Сменить тему">
      <span className="to-evening">
        <MoonStar aria-hidden="true" size={21} strokeWidth={1.5} />
        <span>Вечерняя тема</span>
      </span>
      <span className="to-day">
        <Sun aria-hidden="true" size={22} strokeWidth={1.5} />
        <span>Дневная тема</span>
      </span>
    </button>
  )
}

export function Header({ site, path }: { site: Site; path: string }) {
  const [open, setOpen] = useState(false)
  const header = useRef<HTMLElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const s = site.settings
  const links = [
    ['/portfolio', 'Портфолио'],
    ['/services', 'Услуги'],
    ...(s.sections.includes('about') ? [['/#about', 'О мастере']] : []),
    ['/reviews', 'Отзывы'],
    ['/contacts', 'Контакты'],
  ]

  useEffect(() => {
    const bar = header.current!
    const progress = bar.parentElement!.querySelector<HTMLElement>('.reading-line')!
    // Measure travel from the most recent turn, ignoring small trackpad reversals.
    let pivot = window.scrollY
    const update = () => {
      const range = document.documentElement.scrollHeight - innerHeight
      const y = Math.max(0, Math.min(window.scrollY, range))
      progress.style.transform = 'scaleX(' + (range > 0 ? y / range : 0) + ')'
      bar.toggleAttribute('data-scrolled', y > 6)
      const hidden = bar.hasAttribute('data-hidden')
      if (y < 110 || bar.hasAttribute('data-open') || (hidden && y < pivot - 12)) {
        bar.removeAttribute('data-hidden')
        pivot = y
      } else if (!hidden && y > pivot + 28) {
        bar.setAttribute('data-hidden', '')
        pivot = y
      } else {
        pivot = hidden ? Math.max(pivot, y) : Math.min(pivot, y)
      }
    }
    update()
    const resize = new ResizeObserver(update)
    resize.observe(bar.parentElement!)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, { passive: true })
    return () => {
      resize.disconnect()
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const bar = header.current!
    const nav = bar.querySelector('nav')!
    nav.scrollTop = 0
    nav.querySelector('a')?.focus({ preventScroll: true })
    const outside = Array.from(bar.parentElement!.children).filter(
      (el): el is HTMLElement => el instanceof HTMLElement && el !== bar && !el.inert,
    )
    outside.forEach((el) => {
      el.inert = true
    })
    const wide = window.matchMedia('(min-width: 951px)')
    const close = () => setOpen(false)
    wide.addEventListener('change', close)
    return () => {
      wide.removeEventListener('change', close)
      outside.forEach((el) => {
        el.inert = false
      })
    }
  }, [open])

  return (
    <header
      ref={header}
      className="masthead edge studio-header"
      data-home={path === '/' || undefined}
      data-open={open || undefined}
      data-lenis-prevent={open || undefined}
      onClick={(event) => {
        if (open && event.target instanceof Element && event.target.closest('a')) setOpen(false)
      }}
      onKeyDown={(event) => {
        if (!open) return
        if (event.key === 'Escape') {
          setOpen(false)
          toggle.current?.focus({ preventScroll: true })
        }
        if (event.key !== 'Tab') return
        const first = event.currentTarget.querySelector<HTMLAnchorElement>('.brand')
        if (event.shiftKey && event.target === first) {
          event.preventDefault()
          toggle.current?.focus()
        } else if (!event.shiftKey && event.target === toggle.current) {
          event.preventDefault()
          first?.focus()
        }
      }}
    >
      <Brand settings={s} />
      <nav id="navigation" className={open ? 'opened' : ''} aria-label="Основное меню">
        {links.map(([href, title], index) => (
          <a
            href={href}
            key={href}
            aria-current={path.startsWith(href) ? 'page' : undefined}
            style={{ animationDelay: 65 + index * 48 + 'ms' }}
          >
            <small aria-hidden="true">{n2(index + 1)}</small>
            {title}
            <ArrowRight aria-hidden="true" />
          </a>
        ))}
        <AppearanceSwitch />
        {s.phone && (
          <a className="menu-phone" href={tel(s.phone)}>
            {s.phone}
          </a>
        )}
        {!s.logo && <Mark imprint />}
      </nav>
      <div className="header-tools">
        <AppearanceSwitch />
        <a className="discuss" href="/contacts#request" aria-label={s.cta}>
          <span>{s.cta}</span>
          <span className="short-cta">Обсудить</span> <ArrowUpRight />
        </a>
      </div>
      <button
        ref={toggle}
        className="burger"
        aria-controls="navigation"
        aria-expanded={open}
        aria-label={open ? 'Закрыть меню' : 'Открыть меню'}
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true" />
      </button>
    </header>
  )
}

import { useEffect, useRef } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ArrowUpRight,
  BriefcaseBusiness,
  ChevronRight,
  ClipboardList,
  ContactRound,
  Images,
  LogOut,
  Menu,
  MessageSquareText,
  Settings2,
  X,
} from 'lucide-react'
import type { User } from '../types'
import { RequestError, request, Session, useContent, useGet, useSummary, useSession } from './api'
import { ErrorBox, Feedback, Loading, useFlash } from './ui'
import Auth from './auth'
import { LeadCard, Leads } from './leads'
import { Catalog, Categories, Editor } from './catalog'
import { Reviews } from './inbox'
import { Settings } from './settings'
import './cabinet.css'

const items = [
  ['/leads', 'Заявки', ClipboardList],
  ['/reviews', 'Отзывы', MessageSquareText],
  ['/projects', 'Портфолио', Images],
  ['/services', 'Услуги', BriefcaseBusiness],
  ['/settings', 'Управление', Settings2],
] as const

function Side({ close }: { close?: () => void }) {
  const { root, me } = useSession()
  const { data: summary } = useSummary()
  const { data: site } = useContent()
  const client = useQueryClient()
  const navigate = useNavigate()
  const logout = useMutation({
    mutationFn: () => request('/auth/logout', 'POST'),
    onSuccess: async () => {
      navigate('/login', { replace: true })
      await client.cancelQueries({ queryKey: ['cabinet'] })
      client.removeQueries({ queryKey: ['cabinet'] })
    },
  })
  return (
    <div className="ca-side">
      <div className="ca-side-brand">
        <Link to={root} onClick={close}>
          {site?.settings.brand || 'Кабинет'}
        </Link>
        {close && (
          <button className="ca-icon" aria-label="Закрыть меню" onClick={close}>
            <X />
          </button>
        )}
      </div>
      <nav aria-label="Кабинет">
        {items.map(([path, label, Icon], i) => {
          const count = path === '/leads' ? summary?.unread : path === '/reviews' ? summary?.pending : 0
          return (
            <div key={path}>
              {(i === 0 || i === 2) && <p className="ca-kicker">{i === 0 ? 'Обращения' : 'Сайт'}</p>}
              <NavLink to={root + path} onClick={close}>
                <Icon />
                {label}
                {!!count && <b>{count}</b>}
              </NavLink>
            </div>
          )
        })}
      </nav>
      <div className="ca-account">
        <a href="/" className="ca-jump">
          <ArrowUpRight />
          Перейти на сайт
        </a>
        <Link to={root + '/settings'} onClick={close}>
          <ContactRound />
          <span>
            {me.full_name || me.email}
            <small className="ca-trunc">{me.email}</small>
          </span>
          <ChevronRight />
        </Link>
        <button onClick={() => logout.mutate()} disabled={logout.isPending}>
          <LogOut />
          Выйти
        </button>
        <ErrorBox error={logout.error} />
      </div>
    </div>
  )
}

function Workspace() {
  const { me, root } = useSession()
  const { pathname } = useLocation()
  const query = useQueryClient()
  const drawer = useRef<HTMLDialogElement>(null)
  const { data: summary } = useSummary()
  const flash = useFlash()
  const unread = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (!summary) return
    if (unread.current !== undefined && summary.unread > unread.current && pathname !== root + '/leads') {
      flash('Новая заявка. Откройте раздел «Заявки».')
    }
    unread.current = summary.unread
  }, [summary, flash, pathname, root])
  useEffect(() => {
    if (!window.EventSource) return
    const events = new EventSource('/api/stream')
    events.onmessage = () => {
      void query.invalidateQueries({
        predicate: ({ queryKey: [area, path] }) =>
          area === 'cabinet' && /^\/(summary|leads|content)/.test(String(path)),
      })
    }
    return () => events.close()
  }, [query])
  useEffect(() => {
    window.scrollTo(0, 0)
    drawer.current?.close()
  }, [pathname])
  if (pathname !== root && !pathname.startsWith(root + '/')) return <Navigate to={root} replace />
  return (
    <div className="ca-shell">
      <aside>
        <Side />
      </aside>
      <dialog aria-label="Навигация" ref={drawer} className="ca-drawer">
        <Side close={() => drawer.current?.close()} />
      </dialog>
      <div className="ca-mobile">
        <button className="ca-icon" aria-label="Открыть меню" onClick={() => drawer.current?.showModal()}>
          <Menu />
        </button>
        <Link to={root} className="ca-trunc">
          {me.full_name || me.email}
        </Link>
        <Link to={root + '/leads'} className="ca-icon" aria-label="Открыть заявки">
          <ClipboardList />
          {!!summary?.unread && <i />}
        </Link>
      </div>
      <main className="ca-main">
        <Routes>
          <Route index element={<Navigate to="leads" replace />} />
          <Route path="leads" element={<Leads />} />
          <Route path="leads/:id" element={<LeadCard />} />
          <Route path="projects" element={<Catalog />} />
          <Route path="projects/categories" element={<Categories />} />
          <Route path="projects/:id" element={<Editor />} />
          <Route path="services" element={<Catalog services />} />
          <Route path="services/:id" element={<Editor services />} />
          <Route path="reviews" element={<Reviews />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to={root} replace />} />
        </Routes>
      </main>
    </div>
  )
}

function Guard() {
  const { data: me, error, refetch } = useGet<User>('/auth/me', 60000)
  if (error instanceof RequestError && (error.status === 401 || error.status === 403))
    return <Navigate to="/login" replace />
  if (error && !me) return <ErrorBox error={error} retry={refetch} />
  return me ? (
    <Session.Provider value={me}>
      <Workspace />
    </Session.Provider>
  ) : (
    <Loading />
  )
}

export default function Cabinet() {
  const { pathname } = useLocation()
  return (
    <div className="ca">
      <Feedback>
        <Routes>
          <Route path="/admin/*" element={<Navigate to="/master" replace />} />
          <Route path="/master/*" element={<Guard />} />
          <Route path="*" element={<Auth key={pathname} />} />
        </Routes>
      </Feedback>
    </div>
  )
}

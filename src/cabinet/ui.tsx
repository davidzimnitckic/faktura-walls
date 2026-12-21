import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Inbox,
  LoaderCircle,
  X,
  type LucideIcon,
} from 'lucide-react'
import { Link } from 'react-router-dom'

export type Children = { children: ReactNode }
const FlashContext = createContext<(message: string, error?: boolean) => void>(() => {})
export const useFlash = () => useContext(FlashContext)

export function Feedback({ children }: Children) {
  const [notice, setNotice] = useState<{ message: string; error: boolean }>()
  const flash = useCallback((message: string, error = false) => setNotice({ message, error }), [])
  useEffect(() => {
    if (!notice) return
    const handle = window.setTimeout(() => setNotice(undefined), notice.error ? 7500 : 3500)
    return () => window.clearTimeout(handle)
  }, [notice])
  return (
    <FlashContext.Provider value={flash}>
      {children}
      {notice && (
        <div
          role={notice.error ? 'alert' : 'status'}
          className={'ca-toast' + (notice.error ? ' ca-error' : '')}
        >
          {notice.error ? <AlertCircle /> : <Check />}
          <span>{notice.message}</span>
          <button type="button" className="ca-icon" aria-label="Скрыть" onClick={() => setNotice(undefined)}>
            <X />
          </button>
        </div>
      )}
    </FlashContext.Provider>
  )
}

type HeadProps = { title: string; note?: string; back?: [string, string]; children?: ReactNode }
export function Head({ title, note, back, children }: HeadProps) {
  return (
    <header className="ca-head">
      <div>
        {back && (
          <Link className="ca-back" to={back[0]}>
            <ChevronLeft />
            {back[1]}
          </Link>
        )}
        <h1>{title}</h1>
        {note && <p>{note}</p>}
      </div>
      {children && <div className="ca-tools">{children}</div>}
    </header>
  )
}
export function Panel({
  title,
  action,
  children,
  className = '',
}: Children & { title?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <section className={'ca-panel ' + className}>
      {(title || action) && (
        <div className="ca-panel-head">
          <h2>{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function Field({
  label,
  children,
  wide,
  hint,
  error,
}: Children & { label: string; wide?: boolean; hint?: string; error?: string }) {
  return (
    <label className={'ca-field' + (wide ? ' ca-wide' : '')}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
      {error && (
        <span className="ca-invalid" role="alert">
          {error}
        </span>
      )}
    </label>
  )
}

export function CheckField({ children, ...input }: Children & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="ca-check">
      <input type="checkbox" {...input} />
      <span>{children}</span>
    </label>
  )
}

export function Loading() {
  return (
    <div className="ca-empty" role="status">
      <LoaderCircle className="ca-spin" />
      Загрузка…
    </div>
  )
}
export function ErrorBox({ error, retry }: { error: unknown; retry?: () => unknown }) {
  if (!error) return null
  return (
    <div className="ca-alert" role="alert">
      <AlertCircle />
      {error instanceof Error ? error.message : 'Операцию не удалось завершить.'}
      {retry && (
        <button className="ca-link" type="button" onClick={retry}>
          Повторить
        </button>
      )}
    </div>
  )
}

export function Empty({
  title,
  note,
  icon: Icon = Inbox,
  children,
}: {
  title: string
  note?: string
  icon?: LucideIcon
  children?: ReactNode
}) {
  return (
    <div className="ca-empty">
      <Icon />
      <strong>{title}</strong>
      {note && <p>{note}</p>}
      {children}
    </div>
  )
}

export function Dialog({ title, close, children }: Children & { title: string; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const modal = ref.current!
    modal.showModal()
    return () => modal.close()
  }, [])
  return (
    <dialog
      className="ca-dialog"
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <div className="ca-panel-head">
        <h2>{title}</h2>
        <button className="ca-icon" type="button" aria-label="Закрыть" onClick={close}>
          <X />
        </button>
      </div>
      <div className="ca-body">{children}</div>
    </dialog>
  )
}

export function Pager({
  page,
  total,
  size,
  setPage,
}: {
  page: number
  total: number
  size: number
  setPage: (p: number) => void
}) {
  const end = Math.max(1, Math.ceil(total / size))
  if (end === 1 && page === 1) return null
  return (
    <nav className="ca-pager" aria-label="Страницы">
      <span>
        Страница {page} из {end}
      </span>
      <button
        className="ca-icon"
        type="button"
        aria-label="Предыдущая страница"
        onClick={() => setPage(page - 1)}
        disabled={page <= 1}
      >
        <ChevronLeft />
      </button>
      <button
        className="ca-icon"
        type="button"
        aria-label="Следующая страница"
        onClick={() => setPage(page + 1)}
        disabled={page >= end}
      >
        <ChevronRight />
      </button>
    </nav>
  )
}

const formatter = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
export function date(value: string | null | undefined) {
  return value && Number.isFinite(Date.parse(value)) ? formatter.format(new Date(value)) : '—'
}
export function plural(n: number, words: [string, string, string]) {
  const i = n % 10
  return n + ' ' + words[n % 100 >= 11 && n % 100 <= 14 ? 2 : i === 1 ? 0 : i >= 2 && i <= 4 ? 1 : 2]
}

import { useEffect, useRef } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Bell, ChevronRight, ClipboardList, MessageSquareText, Phone, Plus, Search } from 'lucide-react'
import type { Lead } from '../types'
import { useAction, useGet, useSession, useSummary } from './api'
import { date, Empty, ErrorBox, Head, Loading, Pager, Panel, plural } from './ui'

const size = 20

function phoneLabel(phone: string) {
  return phone.replace(/^\+?375(\d{2})(\d{3})(\d{2})(\d{2})$/, '+375 ($1) $2-$3-$4')
}

export function Leads() {
  const { root } = useSession()
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number.parseInt(params.get('page') || '1', 10) || 1)
  const q = params.get('q') || ''
  const unread = params.get('unread') === '1'
  const { data: summary } = useSummary()
  const { data, error, refetch } = useGet<{ items: Lead[]; total: number }>('/leads?' + params, 30000)

  return (
    <>
      <Head title="Заявки">
        <Link className="ca-btn ca-primary" to={root + '/projects/new'}>
          <Plus />
          Добавить работу
        </Link>
      </Head>
      <div className="ca-alerts" aria-live="polite">
        {!!summary?.unread && (
          <Link className="ca-alert" to={unread ? root + '/leads' : '?unread=1'}>
            <Bell />
            <span>{plural(summary.unread, ['новая заявка', 'новые заявки', 'новых заявок'])}</span>
            <small>{unread ? 'Показать все' : 'Посмотреть'}</small>
            <ChevronRight />
          </Link>
        )}
        {!!summary?.pending && (
          <Link className="ca-alert ca-review-alert" to={root + '/reviews?pending=1'}>
            <MessageSquareText />
            <span>{plural(summary.pending, ['отзыв', 'отзыва', 'отзывов'])} на проверке</span>
            <ChevronRight />
          </Link>
        )}
      </div>
      <Panel>
        <form
          className="ca-body ca-filters ca-lead-search"
          key={q}
          onSubmit={(e) => {
            e.preventDefault()
            const term = String(new FormData(e.currentTarget).get('q') || '').trim()
            setParams(term ? { q: term } : {})
          }}
        >
          <span className="ca-input-icon ca-search">
            <Search />
            <input
              aria-label="Поиск заявок"
              type="search"
              name="q"
              defaultValue={q}
              maxLength={150}
              placeholder="Имя, телефон, почта или номер"
            />
          </span>
          <button className="ca-btn">Найти</button>
          {(unread || q) && (
            <Link className="ca-btn" to={root + '/leads'}>
              Все заявки
            </Link>
          )}
        </form>
        <ErrorBox error={error} retry={refetch} />
        {!error &&
          (!data ? (
            <Loading />
          ) : data.items.length ? (
            data.items.map((l) => (
              <Link
                className={'ca-item ca-inquiry' + (!l.opened_at ? ' ca-unread' : '')}
                key={l.id}
                to={root + '/leads/' + l.id}
              >
                <div>
                  <strong>{l.name}</strong>
                  {!l.opened_at && <span className="ca-tag ca-new">Новая</span>}
                  <small>
                    {l.service_title || 'Консультация'} · № {l.public_number}
                  </small>
                </div>
                <span>{phoneLabel(l.phone)}</span>
                <small>{date(l.created_at)}</small>
                <ChevronRight />
              </Link>
            ))
          ) : (
            <Empty
              icon={ClipboardList}
              title={q ? 'Ничего не найдено' : unread ? 'Все заявки просмотрены' : 'Заявок пока нет'}
              note={
                q
                  ? 'Попробуйте поиск по телефону или имени.'
                  : unread
                    ? undefined
                    : 'Когда клиент заполнит форму на сайте, здесь появятся его контакты.'
              }
            />
          ))}
        {data && (
          <Pager
            page={page}
            total={data.total}
            size={size}
            setPage={(p) => {
              const next = new URLSearchParams(params)
              next.set('page', String(p))
              setParams(next)
            }}
          />
        )}
      </Panel>
    </>
  )
}

export function LeadCard() {
  const { id } = useParams()
  const { root } = useSession()
  const path = '/leads/' + id
  const { data, error, refetch } = useGet<{ lead: Lead; notes: { body: string; created_at: string }[] }>(path)
  const { mutate, error: readError } = useAction()
  const marked = useRef<string>('')
  const lead = data?.lead
  useEffect(() => {
    if (lead && !lead.opened_at && marked.current !== lead.id) {
      marked.current = lead.id
      mutate({ path: path + '/open' })
    }
  }, [lead, mutate, path])
  if (!lead) return error ? <ErrorBox error={error} retry={refetch} /> : <Loading />
  return (
    <>
      <Head
        title={'Заявка № ' + lead.public_number}
        back={[root + '/leads', 'Все заявки']}
        note={date(lead.created_at)}
      />
      <ErrorBox error={readError} retry={() => mutate({ path: path + '/open' })} />
      <div className="ca-pair">
        <Panel title={lead.name}>
          <div className="ca-body ca-stack">
            <a className="ca-number" href={'tel:' + lead.phone}>
              {phoneLabel(lead.phone)}
            </a>
            {lead.email && <a href={'mailto:' + lead.email}>{lead.email}</a>}
            <div className="ca-tools">
              <a className="ca-btn ca-primary" href={'tel:' + lead.phone}>
                <Phone />
                Позвонить
              </a>
              {lead.email && (
                <a className="ca-btn" href={'mailto:' + lead.email}>
                  Написать
                </a>
              )}
            </div>
          </div>
        </Panel>
        <Panel title={lead.service_title || 'Консультация'}>
          <div className="ca-body">
            <p className="ca-pre">{lead.message || 'Клиент не оставил комментарий.'}</p>
          </div>
        </Panel>
      </div>
      {!!data?.notes.length && (
        <Panel title="Сохранённые заметки">
          {data.notes.map((n) => (
            <div key={n.created_at} className="ca-body">
              <small>{date(n.created_at)}</small>
              <p className="ca-pre">{n.body}</p>
            </div>
          ))}
        </Panel>
      )}
    </>
  )
}

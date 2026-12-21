import { useSearchParams } from 'react-router-dom'
import { Check, Trash2, MessageSquareText, X } from 'lucide-react'
import { useAction, useContent } from './api'
import { date, Empty, ErrorBox, Head, Loading, Panel } from './ui'

const statuses = {
  pending: 'На проверке',
  approved: 'Опубликован',
  rejected: 'Отклонён',
  archived: 'В архиве',
}

export function Reviews() {
  const { data: site, error, refetch } = useContent()
  const [params, setParams] = useSearchParams()
  const save = useAction()
  const pending = params.get('pending') === '1'
  const rows = site?.reviews.filter((r) => !pending || r.status === 'pending')
  return (
    <>
      <Head title="Отзывы">
        <button className="ca-btn" onClick={() => setParams(pending ? {} : { pending: '1' })}>
          {pending ? 'Все отзывы' : 'Только на проверке'}
        </button>
      </Head>
      <ErrorBox error={error} retry={refetch} />
      <ErrorBox error={save.error} />
      {!error &&
        (!rows ? (
          <Loading />
        ) : !rows.length ? (
          <Panel>
            <Empty
              icon={MessageSquareText}
              title={pending ? 'Все отзывы проверены' : 'Отзывов пока нет'}
              note="Новые отзывы появятся здесь перед публикацией."
            />
          </Panel>
        ) : (
          rows.map((r) => (
            <Panel
              key={r.id}
              title={r.author_name}
              action={<span className={'ca-tag ca-' + r.status}>{statuses[r.status]}</span>}
            >
              <div className="ca-body ca-stack">
                <small>
                  {date(r.created_at)}
                  {r.rating ? ' · ' + r.rating + ' из 5' : ''}
                </small>
                <p className="ca-pre">{r.body}</p>
                <div className="ca-tools">
                  {r.status !== 'approved' && (
                    <button
                      className="ca-btn ca-primary"
                      disabled={save.isPending}
                      onClick={() =>
                        save.mutate({
                          path: '/reviews/' + r.id,
                          method: 'PATCH',
                          data: { status: 'approved' },
                          message: 'Отзыв опубликован',
                        })
                      }
                    >
                      <Check />
                      Опубликовать
                    </button>
                  )}
                  {(r.status === 'pending' || r.status === 'approved') && (
                    <button
                      className="ca-btn"
                      disabled={save.isPending}
                      onClick={() =>
                        save.mutate({
                          path: '/reviews/' + r.id,
                          method: 'PATCH',
                          data: { status: 'rejected' },
                          message: 'Отзыв скрыт',
                        })
                      }
                    >
                      <X />
                      {r.status === 'approved' ? 'Скрыть' : 'Отклонить'}
                    </button>
                  )}
                  <button
                    className="ca-btn ca-danger"
                    disabled={save.isPending}
                    onClick={() => {
                      if (
                        window.confirm(
                          'Удалить отзыв от «' + r.author_name + '»? Восстановить его не получится.',
                        )
                      )
                        save.mutate({ path: '/reviews/' + r.id, method: 'DELETE', message: 'Отзыв удалён' })
                    }}
                  >
                    <Trash2 />
                    Удалить отзыв
                  </button>
                </div>
              </div>
            </Panel>
          ))
        ))}
    </>
  )
}

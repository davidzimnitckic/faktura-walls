import { useState } from 'react'
import { Mail, Save } from 'lucide-react'
import type { MailSettings, Settings as SiteSettings } from '../types'
import { useAction, useContent, useGet } from './api'
import { ErrorBox, Field, Head, Loading, Panel } from './ui'

function MailPanel() {
  const { data, error, refetch } = useGet<MailSettings>('/mail-settings')
  const [draft, setDraft] = useState<string>()
  const save = useAction()
  const send = useAction()
  if (!data) return error ? <ErrorBox error={error} retry={refetch} /> : <Loading />
  const address = draft ?? data.notification_email
  const dirty = address !== data.notification_email
  const ready = data.email_configured && !!data.notification_email
  return (
    <Panel title="Письма о новых заявках">
      <form
        className="ca-stack ca-body"
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate(
            {
              path: '/mail-settings',
              method: 'PUT',
              data: { notification_email: address.trim() },
              message: 'Адрес сохранён',
            },
            { onSuccess: () => setDraft(undefined) },
          )
        }}
      >
        <Field
          label="Почта для заявок"
          hint="Адрес виден только в кабинете. Чтобы отключить письма, очистите поле и сохраните."
        >
          <input
            type="email"
            placeholder="name@example.com"
            autoComplete="off"
            maxLength={254}
            value={address}
            disabled={save.isPending}
            onChange={(e) => setDraft(e.target.value)}
          />
        </Field>
        {!data.email_configured ? (
          <small>
            Отправка писем ещё не подключена. Адрес можно сохранить сейчас. Для отправки нужно настроить
            сервис Resend на сервере. Все заявки останутся в кабинете.
          </small>
        ) : (
          ready && <small>На этот адрес будут приходить контакты клиента и текст заявки.</small>
        )}
        <div className="ca-tools">
          <button className="ca-btn ca-primary" type="submit" disabled={!dirty || save.isPending}>
            <Mail />
            Сохранить почту
          </button>
          {ready && (
            <button
              className="ca-btn"
              type="button"
              disabled={dirty || send.isPending}
              onClick={() =>
                send.mutate({ path: '/email/test', message: 'Проверочное письмо поставлено в очередь' })
              }
            >
              Отправить тест
            </button>
          )}
        </div>
        <ErrorBox error={save.error || send.error} />
      </form>
    </Panel>
  )
}

export function Settings() {
  const { data: site, error, refetch } = useContent()
  const save = useAction()
  const [draft, setDraft] = useState<Partial<SiteSettings>>({})
  if (!site) return error ? <ErrorBox error={error} retry={refetch} /> : <Loading />
  const data = { ...site.settings, ...draft }
  const field = (
    key: 'hero_title' | 'hero_description' | 'about' | 'portfolio_intro' | 'privacy',
    label: string,
    rows: number,
    maxLength: number,
  ) => (
    <Field label={label}>
      <textarea
        rows={rows}
        disabled={save.isPending}
        maxLength={maxLength}
        value={data[key]}
        required={key === 'hero_title' || key === 'privacy'}
        onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
      />
    </Field>
  )
  return (
    <>
      <Head title="Управление" note="Тексты на сайте обновятся после сохранения." />
      <MailPanel />
      <form
        className="ca-stack"
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate(
            { path: '/settings', method: 'PUT', data: draft, message: 'Настройки опубликованы' },
            { onSuccess: () => setDraft({}) },
          )
        }}
      >
        <div className="ca-pair">
          <Panel title="Главная страница">
            <div className="ca-body ca-stack">
              {field('hero_title', 'Заголовок', 2, 200)}
              {field('hero_description', 'Вступление', 3, 800)}
              {field('about', 'О мастере', 6, 10000)}
            </div>
          </Panel>
          <div className="ca-stack">
            <Panel title="Портфолио">
              <div className="ca-body">{field('portfolio_intro', 'Текст над работами', 4, 800)}</div>
            </Panel>
            <details className="ca-panel ca-collapse">
              <summary>Условия обработки данных</summary>
              <div className="ca-body">{field('privacy', 'Текст согласия', 10, 100000)}</div>
            </details>
          </div>
        </div>
        <div className="ca-dock">
          <ErrorBox error={save.error} />
          <button className="ca-btn ca-primary" disabled={save.isPending || !Object.keys(draft).length}>
            <Save />
            Сохранить настройки
          </button>
        </div>
      </form>
    </>
  )
}

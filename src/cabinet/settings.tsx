import { useState } from 'react'
import { Save } from 'lucide-react'
import type { Settings as SiteSettings } from '../types'
import { useAction, useContent } from './api'
import { ErrorBox, Field, Head, Loading, Panel } from './ui'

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

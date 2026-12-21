import { useEffect, useId, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { ArrowUpRight, Star } from 'lucide-react'
import type { Site } from './types'
import { phonePlaceholder, tel } from './catalog'
import './FormMotion.css'

interface Fields {
  name: string
  phone: string
  email: string
  service_id: string
  message: string
  consent: boolean
  website: string
}
export function RequestForm({ site, review = false }: { site: Site; review?: boolean }) {
  const search = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search)
  const service = site.services.find((s) => s.slug === search.get('service'))
  const project = site.projects.find((p) => p.slug === search.get('project'))
  const [notice, setNotice] = useState<{ title: string; detail: string } | null>(null)
  const [rating, setRating] = useState(0)
  const formId = useId()
  const confirmation = useRef<HTMLParagraphElement>(null)
  const {
    register,
    formState: { isSubmitting, errors },
    handleSubmit,
    setError,
    setFocus,
    reset,
  } = useForm<Fields>({
    defaultValues: {
      service_id: service?.id ?? '',
      message: project ? 'Мне понравилась работа «' + project.title + '». ' : '',
    },
  })
  useEffect(() => {
    if (notice) confirmation.current?.focus()
  }, [notice])

  const describedField = (field: keyof Fields) => ({
    'aria-labelledby': formId + field,
    'aria-invalid': Boolean(errors[field]),
    'aria-describedby': errors[field] ? formId + field + '-error' : undefined,
  })
  const fieldError = (field: keyof Fields) =>
    errors[field] && (
      <small role="alert" id={formId + field + '-error'}>
        {errors[field].message}
      </small>
    )

  const send = handleSubmit(async (data) => {
    try {
      const payload = review
        ? {
            author_name: data.name,
            body: data.message,
            rating: rating || null,
            consent: data.consent,
            website: data.website,
          }
        : {
            ...data,
            service_id: data.service_id || null,
            source: window.location.pathname + (project ? '?project=' + project.slug : ''),
          }
      const response = await fetch('/api/public/' + (review ? 'reviews' : 'leads'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const result = await response.json()
      if (!response.ok) {
        setError('root', { message: result.error || 'Проверьте заполнение полей.' })
        return
      }
      if (review ? !result.ok : !result.public_number) throw Error()
      setNotice(
        review
          ? { title: 'Спасибо за отзыв!', detail: 'Он отправлен на модерацию.' }
          : {
              title: 'Заявка № ' + result.public_number + ' принята.',
              detail: 'Свяжусь с вами по указанному телефону.',
            },
      )
      reset()
      setRating(0)
    } catch {
      setError('root', {
        message: 'Не удалось подтвердить отправку. Проверьте соединение и попробуйте ещё раз.',
      })
    }
  })
  if (notice)
    return (
      <div className="sent">
        <svg
          className="sent-mark"
          aria-hidden="true"
          width="56"
          height="56"
          viewBox="0 0 56 56"
          fill="none"
          stroke="currentColor"
        >
          <circle cx="28" cy="28" r="26" pathLength="1" transform="rotate(-90 28 28)" strokeLinecap="round" />
          <path
            d="M16 28.5 24 36 40 20"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength="1"
          />
        </svg>
        <p role="status" tabIndex={-1} ref={confirmation}>
          <span className="sent-title">{notice.title}</span> {notice.detail}
        </p>
        <button
          className="ink-link"
          onClick={() => {
            setNotice(null)
            requestAnimationFrame(() => setFocus('name'))
          }}
        >
          Заполнить снова
        </button>
      </div>
    )
  return (
    <form className="request-form" noValidate aria-busy={isSubmitting} onSubmit={send}>
      <label className={review ? 'span' : ''}>
        <span id={formId + 'name'}>Имя *</span>
        <span className="form-rule">
          <input
            required
            {...describedField('name')}
            autoComplete="name"
            maxLength={100}
            placeholder="Ваше имя"
            {...register('name', {
              validate: (v) => v.trim().length >= 2 || 'Укажите имя, минимум два символа',
            })}
          />
        </span>
        {fieldError('name')}
      </label>
      {!review ? (
        <>
          <label>
            <span id={formId + 'phone'}>Телефон *</span>
            <span className="form-rule">
              <input
                required
                {...describedField('phone')}
                type="tel"
                autoComplete="tel"
                maxLength={30}
                placeholder={phonePlaceholder}
                {...register('phone', {
                  validate: (v) =>
                    (/^\+?[\d\s().-]+$/.test(v.trim()) && /^\d{7,15}$/.test(v.replace(/\D/g, ''))) ||
                    'Проверьте номер телефона',
                })}
              />
            </span>
            {fieldError('phone')}
          </label>
          <label>
            <span id={formId + 'email'}>Электронная почта</span>
            <span className="form-rule">
              <input
                {...describedField('email')}
                type="email"
                autoComplete="email"
                maxLength={254}
                placeholder="Необязательно"
                {...register('email', {
                  pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Проверьте адрес почты' },
                })}
              />
            </span>
            {fieldError('email')}
          </label>
          <label className="span">
            Услуга
            <span className="form-rule">
              <select {...register('service_id')}>
                <option value="">Не определился</option>
                {site.services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </span>
          </label>
        </>
      ) : (
        site.settings.ratings && (
          <fieldset className="span">
            <legend>Ваша оценка</legend>
            {[1, 2, 3, 4, 5].map((i) => (
              <button
                key={i}
                type="button"
                aria-label={'Оценка ' + i}
                aria-pressed={i === rating}
                onClick={() => setRating(rating === i ? 0 : i)}
              >
                <Star fill={i <= rating ? 'currentColor' : 'none'} />
              </button>
            ))}
          </fieldset>
        )
      )}
      <label className="span">
        <span id={formId + 'message'}>{review ? 'Отзыв *' : 'Комментарий'}</span>
        <span className="form-rule">
          <textarea
            required={review}
            {...describedField('message')}
            rows={3}
            maxLength={2000}
            placeholder={review ? 'Расскажите о результате работы' : 'Что хотите изменить в интерьере?'}
            {...register('message', {
              validate: (v) => !review || v.trim().length >= 10 || 'Напишите хотя бы 10 символов',
            })}
          />
        </span>
        {fieldError('message')}
      </label>
      <input type="text" hidden tabIndex={-1} autoComplete="off" {...register('website')} />
      <div className="span">
        <label className="agree">
          <input
            type="checkbox"
            required
            {...describedField('consent')}
            {...register('consent', { required: 'Для отправки нужно ваше согласие' })}
          />
          <span id={formId + 'consent'}>
            {review
              ? 'Соглашаюсь на публикацию отзыва и обработку данных'
              : 'Даю согласие на обработку персональных данных'}{' '}
            в соответствии с{' '}
            <a href="/privacy" target="_blank" rel="noreferrer">
              политикой конфиденциальности
            </a>
          </span>
        </label>
        {fieldError('consent')}
        {errors.root && <small role="alert">{errors.root.message}</small>}
      </div>
      <button className="solid span" disabled={isSubmitting} type="submit">
        {isSubmitting ? 'Отправка…' : review ? 'Отправить отзыв' : 'Отправить заявку'} <ArrowUpRight />
      </button>
    </form>
  )
}

export function Contacts({ site, home = false }: { site: Site; home?: boolean }) {
  const s = site.settings
  const H = home ? 'h2' : 'h1'
  return (
    <section className={'contacts' + (home ? ' section edge' : '')} id="request">
      <div>
        <div className="kicker">
          <i />
          Контакты
        </div>
        <H>
          Обсудим
          <br />
          <em>ваш проект?</em>
        </H>
        <p>Оставьте номер телефона. Я свяжусь с вами, чтобы уточнить детали и подобрать покрытие.</p>
        <div className="contact-data">
          {s.city && <p>{s.city}</p>}
          {s.hours && <p>{s.hours}</p>}
          {s.phone && <a href={tel(s.phone)}>{s.phone}</a>}
          {s.email && <a href={'mailto:' + s.email}>{s.email}</a>}
          {(['telegram', 'whatsapp', 'instagram'] as const).map(
            (k) =>
              s[k] && (
                <a key={k} href={s[k]} target="_blank" rel="noreferrer" className="external">
                  {{ telegram: 'Telegram', whatsapp: 'WhatsApp', instagram: 'Instagram' }[k]}
                  <ArrowUpRight size={16} />
                </a>
              ),
          )}
        </div>
      </div>
      <RequestForm site={site} />
    </section>
  )
}

export function Reviews({ site, home = false }: { site: Site; home?: boolean }) {
  const rows = site.reviews.filter((r) => r.status === 'approved')
  if (home && !rows.length) return null
  return (
    <section className={home ? 'section edge' : ''}>
      <div className="section-top">
        {home ? <h2>Отзывы</h2> : <h1>Отзывы</h1>}
        {home && (
          <a className="ink-link" href="/reviews">
            Все отзывы
            <ArrowUpRight />
          </a>
        )}
      </div>
      <div className="review-grid">
        {!rows.length && (
          <p>
            Здесь появятся отзывы после проверки. Если мы уже работали вместе, расскажите, как вам результат.
          </p>
        )}
        {rows.slice(0, home ? 2 : undefined).map((r) => (
          <blockquote key={r.id}>
            <p>«{r.body}»</p>
            <footer>
              {r.author_name}{' '}
              <time dateTime={r.created_at}>
                {new Date(r.created_at).toLocaleDateString('ru-RU', { timeZone: 'UTC' })}
              </time>
              {site.settings.ratings && r.rating && <span>{'★'.repeat(r.rating)}</span>}
            </footer>
          </blockquote>
        ))}
      </div>
      {!home && (
        <div className="review-write">
          <h2>Оставить отзыв</h2>
          <RequestForm review site={site} />
        </div>
      )}
    </section>
  )
}

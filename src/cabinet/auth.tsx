import { useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, CheckCircle, Eye, EyeOff, KeyRound } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import type { User } from '../types'
import { request } from './api'
import { ErrorBox, Field, useFlash } from './ui'

export default function Auth() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const client = useQueryClient()
  const flash = useFlash()
  const [params] = useSearchParams()
  const token = params.get('token')
  const type = params.get('type') || undefined
  const forgot = pathname === '/forgot-password'
  const reset = pathname === '/reset-password'
  const login = !forgot && !reset
  const [sent, setSent] = useState<'local' | 'email' | null>(null)
  const [reveal, setReveal] = useState(false)
  const [failure, setFailure] = useState<unknown>()
  const schema = z.object({
    email: reset ? z.string().optional() : z.string().trim().email('Введите адрес электронной почты'),
    password: forgot
      ? z.string().optional()
      : z
          .string()
          .min(reset ? 10 : 1, reset ? 'Минимум 10 символов' : 'Введите пароль')
          .max(128, 'До 128 символов'),
  })
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) })
  const submit = handleSubmit(async ({ email, password }) => {
    setFailure(undefined)
    try {
      if (forgot) {
        const result = await request<{ delivery: 'local' | 'email' }>('/auth/forgot', 'POST', { email })
        setSent(result.delivery)
      } else if (reset) {
        await request('/auth/reset', 'POST', { password, token, type })
        flash('Пароль сохранён. Теперь можно войти.')
        navigate('/login', { replace: true })
      } else {
        const user = await request<User>('/auth/login', 'POST', { email, password })
        client.removeQueries({ queryKey: ['cabinet'] })
        client.setQueryData(['cabinet', '/auth/me'], user)
        navigate('/master', { replace: true })
      }
    } catch (error) {
      setFailure(error)
    }
  })
  return (
    <main className="ca-auth">
      <section className="ca-panel">
        <div className="ca-auth-emblem">{sent ? <CheckCircle /> : <KeyRound />}</div>
        <h1>
          {sent
            ? sent === 'local'
              ? 'Проверьте файл на компьютере'
              : 'Проверьте почту'
            : forgot
              ? 'Восстановление доступа'
              : reset
                ? 'Новый пароль'
                : 'Вход для мастера'}
        </h1>
        {sent ? (
          <p>
            {sent === 'local'
              ? 'Если адрес указан верно, откройте файл .local/reset-mail.txt в папке проекта и перейдите по ссылке для смены пароля.'
              : 'Если учётная запись существует, на её адрес отправлена ссылка для смены пароля.'}
          </p>
        ) : reset && !token ? (
          <p>
            Не удалось прочитать ссылку.{' '}
            <Link className="ca-link" to="/forgot-password">
              Запросить новую
            </Link>
          </p>
        ) : (
          <form onSubmit={submit} className="ca-stack" noValidate>
            {!reset && (
              <Field label="Электронная почта" error={errors.email?.message}>
                <input
                  autoComplete={login ? 'username' : 'email'}
                  type="email"
                  {...register('email')}
                  required
                />
              </Field>
            )}
            {!forgot && (
              <Field
                label={reset ? 'Задайте пароль' : 'Пароль'}
                error={errors.password?.message}
                hint={reset ? 'От 10 до 128 символов' : undefined}
              >
                <span className="ca-input-icon">
                  <input
                    aria-label={reset ? 'Задайте пароль' : 'Пароль'}
                    type={reveal ? 'text' : 'password'}
                    autoComplete={reset ? 'new-password' : 'current-password'}
                    {...register('password')}
                    required
                  />
                  <button
                    type="button"
                    className="ca-icon"
                    aria-label={reveal ? 'Скрыть пароль' : 'Показать пароль'}
                    onClick={() => setReveal(!reveal)}
                  >
                    {reveal ? <EyeOff /> : <Eye />}
                  </button>
                </span>
              </Field>
            )}
            <ErrorBox error={failure} />
            <button type="submit" className="ca-btn ca-primary" disabled={isSubmitting}>
              {forgot ? 'Отправить ссылку' : reset ? 'Сохранить пароль' : 'Войти'}
              <ArrowRight />
            </button>
            {login && (
              <Link className="ca-link" to="/forgot-password">
                Забыли пароль?
              </Link>
            )}
            {login && import.meta.env.DEV && (
              <small>Доступ для локального запуска хранится в файле .local/access.txt</small>
            )}
          </form>
        )}
      </section>
      <a className="ca-back" href={login ? '/' : '/login'}>
        <ArrowLeft />
        {login ? 'На сайт' : 'Вернуться ко входу'}
      </a>
    </main>
  )
}

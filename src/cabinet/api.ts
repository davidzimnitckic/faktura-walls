import { createContext, useContext } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Site, User } from '../types'
import { useFlash } from './ui'

export const Session = createContext<User | null>(null)
export function useSession() {
  const me = useContext(Session)!
  return { me, root: '/master' }
}

export class RequestError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
export async function request<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch('/api' + path, {
    method,
    signal,
    cache: 'no-store',
    credentials: 'same-origin',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch((error) => {
    if (signal?.aborted) throw error
    throw new Error('Нет связи с сервером. Проверьте подключение и повторите попытку.')
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/')) window.location.replace('/login')
    throw new RequestError(res.status, data?.error || 'Сервер не смог обработать запрос.')
  }
  return data
}

export function useGet<T>(path: string, interval?: number) {
  return useQuery({
    queryKey: ['cabinet', path],
    queryFn: ({ signal }) => request<T>(path, 'GET', undefined, signal),
    refetchInterval: interval ?? false,
    retry: false,
    staleTime: 5000,
  })
}
export const useContent = () => useGet<Site>('/content')
export const useSummary = () => useGet<{ unread: number; pending: number }>('/summary', 30000)

type Action = { path: string; method?: 'POST' | 'PUT' | 'PATCH' | 'DELETE'; data?: unknown; message?: string }
export function useAction<T = unknown>() {
  const query = useQueryClient()
  const flash = useFlash()
  return useMutation({
    mutationFn: ({ path, method = 'POST', data }: Action) => request<T>(path, method, data),
    onSuccess: async (_, action) => {
      if (action.message) flash(action.message)
      await query.invalidateQueries({ queryKey: ['cabinet'] })
    },
  })
}

// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { randomUUID } from 'node:crypto'
import { serveMail } from '../supabase/functions/mail/relay'

describe('Почтовый обработчик без реальных писем', () => {
  const config = { secret: randomUUID(), sender: 'studio@example.test', key: randomUUID() }
  const event = randomUUID()
  const makeRequest = () =>
    new Request('https://example.test/mail', {
      method: 'POST',
      headers: { 'x-mail-token': config.secret, 'Idempotency-Key': event },
      body: JSON.stringify({
        to: ['receiver@example.test'],
        from: 'other@example.test',
        html: '<p>Заявка</p>',
        text: 'Заявка',
        subject: 'Проверка',
      }),
    })
  it('передаёт получателя, ключ повтора и только серверный адрес отправителя', async () => {
    const seen: RequestInit[] = []
    const send: typeof fetch = async (_url, opts) => {
      seen.push(opts!)
      return Response.json({ id: 'record-test' })
    }
    const result = await serveMail(makeRequest(), config, send)
    expect(await result.json()).toEqual({ id: 'record-test' })
    expect(seen).toHaveLength(1)
    expect(new Headers(seen[0].headers).get('Idempotency-Key')).toBe(event)
    expect(JSON.parse(String(seen[0].body))).toMatchObject({
      from: config.sender,
      to: ['receiver@example.test'],
    })
  })
  it('отражает временный отказ без текста ответа провайдера', async () => {
    const result = await serveMail(
      makeRequest(),
      config,
      async () => new Response('Не отображать', { status: 503 }),
    )
    expect(result.status).toBe(503)
    expect(await result.text()).toBe('')
  })
  it('не вызывает провайдера без настроек', async () => {
    let called = false
    const result = await serveMail(makeRequest(), {}, async () => {
      called = true
      return new Response()
    })
    expect(result.status).toBe(503)
    expect(called).toBe(false)
  })
})

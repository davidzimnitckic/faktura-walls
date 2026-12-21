import { timingSafeEqual } from 'node:crypto'

type Config = { secret?: string; key?: string; sender?: string }

export async function serveMail(request: Request, config: Config, send = fetch) {
  if (request.method !== 'POST') return new Response(null, { status: 405 })
  const { secret, key, sender } = config
  if (!secret || secret.length < 32 || !key || !sender) return new Response(null, { status: 503 })
  const received = request.headers.get('x-mail-token') ?? ''
  const encoder = new TextEncoder()
  const a = encoder.encode(received)
  const b = encoder.encode(secret)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return new Response(null, { status: 403 })
  const id = request.headers.get('Idempotency-Key') ?? ''
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response(null, { status: 400 })
  const data = await request.json().catch(() => null)
  if (
    !data ||
    !Array.isArray(data.to) ||
    data.to.length !== 1 ||
    typeof data.to[0] !== 'string' ||
    !/^[^\s@,]+@[^\s@,]+$/.test(data.to[0]) ||
    data.to[0].length > 254 ||
    typeof data.subject !== 'string' ||
    /[\r\n]/.test(data.subject) ||
    data.subject.length > 200 ||
    typeof data.html !== 'string' ||
    data.html.length > 60000 ||
    typeof data.text !== 'string' ||
    data.text.length > 20000
  )
    return new Response(null, { status: 400 })
  try {
    const response = await send('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + key, 'Content-Type': 'application/json', 'Idempotency-Key': id },
      body: JSON.stringify({
        from: sender,
        to: data.to,
        subject: data.subject,
        html: data.html,
        text: data.text,
      }),
      signal: AbortSignal.timeout(9000),
    })
    if (!response.ok) return new Response(null, { status: response.status })
    const result = await response.json()
    if (!result.id) return new Response(null, { status: 502 })
    return Response.json({ id: result.id })
  } catch {
    return new Response(null, { status: 503 })
  }
}

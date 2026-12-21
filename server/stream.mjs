import { currentUser } from './auth.mjs'

export function startStream(db) {
  const clients = new Set()
  return {
    publish: () => {
      for (const client of clients) client.write('data: refresh\n\n')
    },
    stream: (req, res) => {
      res.set({
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'private, no-store',
        'X-Accel-Buffering': 'no',
      })
      res.flushHeaders()
      clients.add(res)
      const ping = setInterval(async () => {
        try {
          if (!(await currentUser(db, req))) return res.end()
          res.write(': keep-alive\n\n')
        } catch {
          res.end()
        }
      }, 25000)
      res.on('close', () => {
        clearInterval(ping)
        clients.delete(res)
      })
    },
    close: () => {
      for (const res of clients) res.end()
    },
  }
}

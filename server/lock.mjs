import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { dataDir, cloud } from './db.mjs'

export async function lockLocal() {
  if (cloud) return async () => {}
  await mkdir(dataDir, { recursive: true, mode: 0o700 })
  const file = path.join(dataDir, 'db.lock')
  try {
    await writeFile(file, String(process.pid), { flag: 'wx', mode: 0o600 })
  } catch (e) {
    if (e.code !== 'EEXIST') throw e
    const pid = Number(await readFile(file, 'utf8'))
    if (pid > 0) {
      try {
        process.kill(pid, 0)
      } catch (err) {
        if (err.code === 'ESRCH') {
          await unlink(file)
          return lockLocal()
        }
      }
    }
    throw Error('Эта база уже открыта. Сначала остановите сервер или резервное копирование.')
  }
  return async () => {
    if ((await readFile(file, 'utf8')) === String(process.pid)) await unlink(file)
  }
}

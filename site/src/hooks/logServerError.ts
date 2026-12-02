import type { AfterErrorHook } from 'payload'
import { logError } from '../lib/errorLog'

// Помилки запитів до Payload (збереження новини, завантаження файлу, службові адреси /api/…) — у журнал
// «Стан сервера» → «Останні помилки сайту». Payload перехоплює їх сам і раніше писав лише в системний журнал
// сервера (journalctl), тож в адмінці їх не було видно. Записуємо лише збої сервера (код 500 і вище),
// не звичайні відмови (неправильне поле, немає доступу, не знайдено).
// Деякі збої може викликати будь-хто спеціально складеним запитом (напр. /api/news?where[…][near]=…).
// Щоб так не можна було засмітити журнал і витіснити з нього справжні помилки (у ньому 200 останніх записів):
// та сама помилка — не частіше разу на хвилину, усього — не більше 20 записів за хвилину.
const seen = new Map<string, number>()
let minute = 0
let inMinute = 0
const allowed = (key: string) => {
  const now = Date.now()
  if (now - minute > 60_000) {
    minute = now
    inMinute = 0
  }
  if ((seen.get(key) || 0) > now - 60_000 || inMinute >= 20) return false
  if (seen.size > 500) seen.clear()
  seen.set(key, now)
  inMinute++
  return true
}

export const logServerError: AfterErrorHook = ({ error, req, collection }) => {
  const status = Number((error as { status?: number })?.status) || 500
  if (status < 500) return
  try {
    const url = req?.url ? new URL(req.url, 'http://local') : null
    const path = url ? url.pathname : collection?.slug ? `/api/${collection.slug}` : '/api'
    const message = String((error as Error)?.message || error).slice(0, 500)
    if (!allowed(`${path}|${message}`)) return
    logError({ at: new Date().toISOString(), path, method: req?.method || '', message, kind: 'api' })
  } catch {
    // журнал не повинен сам ламати відповідь
  }
}

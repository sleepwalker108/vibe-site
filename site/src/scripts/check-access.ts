// Перевірка прав доступу: звертається до API сайту як відвідувач БЕЗ входу й пробує все змінити.
// Запускається сама перед кожною збіркою (scripts/build.mjs): якщо щось дозволено — збірка зупиняється,
// і nartu-update лишає попередню версію. Окремо:  npm run payload run src/scripts/check-access.ts
// Нічого не змінює: звертається лише до запису № 999999999, якого не існує.
import { REST_DELETE, REST_GET, REST_PATCH, REST_POST } from '@payloadcms/next/routes'
import { getPayload } from 'payload'
import config from '../payload.config'
import { PUBLIC_ENDPOINTS } from '../lib/lockDown'

const payload = await getPayload({ config })
const handlers = { get: REST_GET(config), post: REST_POST(config), patch: REST_PATCH(config), delete: REST_DELETE(config) }
type Method = keyof typeof handlers

const problems: string[] = []
let checked = 0

const call = async (method: Method, path: string, body?: unknown) => {
  const slug = path.split('?')[0].split('/').filter(Boolean)
  const req = new Request(`http://localhost/api${path}`, {
    method: method.toUpperCase(),
    headers: { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return handlers[method](req, { params: Promise.resolve({ slug }) })
}
const mustDeny = async (method: Method, path: string, body?: unknown) => {
  checked++
  const res = await call(method, path, body)
  // 501 — адресу вимкнено в самому Payload
  if (![401, 403, 501].includes(res.status)) problems.push(`${method.toUpperCase()} /api${path} → ${res.status} (очікували відмову 401/403)`)
}

const none = 'where[id][equals]=999999999'
for (const { slug } of payload.config.collections) {
  await mustDeny('patch', `/${slug}?${none}`, {})
  await mustDeny('patch', `/${slug}/999999999`, {})
  await mustDeny('delete', `/${slug}?${none}`)
  await mustDeny('delete', `/${slug}/999999999`)
  await mustDeny('post', `/${slug}`, {})
}
for (const slug of ['users', 'audit-log', 'visits', 'media']) await mustDeny('get', `/${slug}?limit=1`)
for (const g of payload.config.globals) {
  await mustDeny('post', `/globals/${g.slug}`, {})
  if (!g.versions?.drafts) continue
  checked++
  const doc = (await (await call('get', `/globals/${g.slug}?draft=true&depth=0`)).json()) as { _status?: string }
  if (doc._status === 'draft') problems.push(`GET /api/globals/${g.slug}?draft=true → видно неопубліковану чернетку`)
}
// власні службові адреси сайту (резервні копії, стан сервера…)
const own = (payload.config.custom?.ownEndpoints || []) as string[]
for (const e of own) {
  if (PUBLIC_ENDPOINTS.includes(e)) continue
  const [method, path] = e.split(' ')
  await mustDeny(method as Method, path.replace(/:\w+/g, '0'), method === 'get' ? undefined : {})
}
if (!own.length) problems.push('Не знайдено переліку службових адрес (config.custom.ownEndpoints)')

if (problems.length) {
  console.error(`\n✖ Права доступу: без входу дозволено зайве (${problems.length}):`)
  for (const p of problems) console.error(`   • ${p}`)
  process.exit(1)
}
console.log(`✔ Права доступу: перевірено ${checked} запитів без входу — усі відхилено`)
process.exit(0)

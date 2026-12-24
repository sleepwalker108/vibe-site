// Картинка з іншого сайту → медіатека (для редактора тексту: скопійована з сайту картинка вставляється сама).
//   POST /api/media-import { url } → { id, filename, url }
// Лише для тих, хто увійшов в адмінку. Захист: лише http(s), лише публічні адреси (не внутрішня мережа й не сам
// сервер — і для кожного переадресування), лише картинки, не більше 15 МБ, 20 секунд на завантаження.
import dns from 'dns/promises'
import net from 'net'
import type { Endpoint } from 'payload'

const MAX = 15 * 1024 * 1024
const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' }

// Внутрішні й службові адреси. Перевіряємо саму адресу, а не її запис: ту саму 127.0.0.1 можна записати
// і як ::ffff:7f00:1, тож порівняння тексту пропускало б її.
const PRIVATE = new net.BlockList()
for (const [ip, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3],
] as const)
  PRIVATE.addSubnet(ip, bits, 'ipv4')
// з IPv6 дозволено лише звичайні адреси інтернету (2000::/3), крім тих, у які вкладають IPv4 (6to4, Teredo)
const PUBLIC_V6 = new net.BlockList()
PUBLIC_V6.addSubnet('2000::', 3, 'ipv6')
const TUNNELS = new net.BlockList()
TUNNELS.addSubnet('2002::', 16, 'ipv6')
TUNNELS.addSubnet('2001::', 32, 'ipv6')

export const isPrivate = (ip: string) => {
  if (net.isIPv4(ip)) return PRIVATE.check(ip, 'ipv4')
  return !net.isIPv6(ip) || !PUBLIC_V6.check(ip, 'ipv6') || TUNNELS.check(ip, 'ipv6')
}

const publicUrl = async (raw: string): Promise<URL> => {
  const u = new URL(raw)
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Підтримуються лише адреси http(s)')
  if (u.username || u.password) throw new Error('Адреса з логіном не підтримується')
  const host = u.hostname.replace(/^\[|\]$/g, '')
  const ips = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true })).map((r) => r.address)
  if (!ips.length || ips.some(isPrivate)) throw new Error('Ця адреса недоступна')
  return u
}

const safeName = (u: URL, ext: string) => {
  let base = ''
  try {
    base = decodeURIComponent(u.pathname.split('/').pop() || '')
  } catch {}
  base = base.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60)
  return `${base || `image-${Date.now()}`}.${ext}`
}

export const mediaImportEndpoints: Endpoint[] = [
  {
    path: '/media-import',
    method: 'post',
    handler: async (req) => {
      if (!req.user) return Response.json({ error: 'Потрібно увійти в адмінку' }, { status: 401 })
      let body: { url?: string } = {}
      try {
        body = (await req.json?.()) || {}
      } catch {}
      const raw = String(body.url || '').trim()
      if (!raw || raw.length > 4000) return Response.json({ error: 'Немає адреси картинки' }, { status: 400 })
      try {
        // переадресування — вручну, щоб перевірити кожну адресу
        let url = await publicUrl(raw)
        let res: Response | null = null
        for (let hop = 0; hop < 4; hop++) {
          res = await fetch(url, {
            redirect: 'manual',
            signal: AbortSignal.timeout(20000),
            // як звичайний браузер — частина сайтів інакше не віддає картинки
            headers: {
              'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36',
              accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
              referer: `${url.origin}/`,
            },
          })
          if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
            url = await publicUrl(new URL(res.headers.get('location')!, url).toString())
            continue
          }
          break
        }
        if (!res || !res.ok) return Response.json({ error: `Сайт не віддав картинку (код ${res?.status ?? '—'})` }, { status: 400 })
        const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
        const ext = TYPES[type]
        if (!ext) return Response.json({ error: 'За цією адресою не картинка (або формат не підтримується)' }, { status: 400 })
        if (Number(res.headers.get('content-length') || 0) > MAX) return Response.json({ error: 'Картинка завелика (понад 15 МБ)' }, { status: 400 })
        // читаємо з обмеженням розміру
        const chunks: Uint8Array[] = []
        let size = 0
        const reader = res.body!.getReader()
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          size += value.length
          if (size > MAX) {
            await reader.cancel()
            return Response.json({ error: 'Картинка завелика (понад 15 МБ)' }, { status: 400 })
          }
          chunks.push(value)
        }
        const data = Buffer.concat(chunks)
        const doc = await req.payload.create({
          collection: 'media',
          data: { alt: '' },
          file: { data, mimetype: type, name: safeName(url, ext), size: data.length },
          req,
          overrideAccess: false,
        })
        return Response.json({ id: doc.id, filename: doc.filename, url: doc.url })
      } catch (e) {
        return Response.json({ error: (e as Error).message || 'Не вдалося завантажити картинку' }, { status: 400 })
      }
    },
  },
]

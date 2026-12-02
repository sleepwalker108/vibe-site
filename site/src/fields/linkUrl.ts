import type { FieldHook } from 'payload'

// Посилання на файли нашої медіатеки зберігаються короткими (/api/media/file/назва.pdf), без домену.
// Кнопка «Копіювати» в медіатеці дає повну адресу з тим доменом, з якого відкрита адмінка
// (IP сервера, localhost, http://…) — така адреса у відвідувачів не відкривалась би.
// Тут її приводимо до вигляду, що працює на будь-якому домені:
//   https://будь-що/api/media/file/Перелік №1984.pdf  →  /api/media/file/%D0%9F…%E2%84%961984.pdf
//   …/admin/collections/media/21  (адреса сторінки файлу в адмінці)  →  /api/media/file/…
const MEDIA_FILE = /^(?:https?:\/\/[^/]+)?\/api\/media\/file\/([^?#]+)/i
const MEDIA_ADMIN = /^(?:https?:\/\/[^/]+)?\/admin\/collections\/media\/(\d+)(?:[/?#]|$)/i

const decode = (s: string) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

export const mediaFileUrl = (filename: string) => `/api/media/file/${encodeURIComponent(filename)}`

// Без звернення до бази (для перевірки й виводу)
export const normalizeMediaLink = (raw: string) => {
  const url = raw.trim()
  const m = url.match(MEDIA_FILE)
  return m ? mediaFileUrl(decode(m[1])) : url
}

export const normalizeLinkUrl: FieldHook = async ({ value, req }) => {
  if (typeof value !== 'string' || !value.trim()) return value
  const url = value.trim()
  const admin = url.match(MEDIA_ADMIN)
  if (admin) {
    try {
      // без req: інакше Payload змінить мову й depth самого збереження (див. hooks/requireUkrainianTitle.ts)
      const doc = await req.payload.findByID({ collection: 'media', id: Number(admin[1]), depth: 0 })
      if (doc?.filename) return mediaFileUrl(doc.filename)
    } catch {
      // файлу з таким номером немає — лишаємо як є, перевірка посилань у «Стані сервера» це покаже
    }
    return url
  }
  return normalizeMediaLink(url)
}

export const linkUrlHooks = { beforeValidate: [normalizeLinkUrl] }

// Перевірка поля «Посилання» під час збереження: що саме не так і як виправити — замість посилання, яке на сайті
// не відкриється («www.site.ua» без https:// браузер вважає сторінкою нашого сайту, «javascript:…» блокується).
// Дозволено: https://… / http://… (інший сайт), /… (сторінка сайту), #… і ?…, tel:…, mailto:…
// required — Payload передає сам; власна перевірка замінює стандартну, тож обов'язковість перевіряємо тут.
export const validateLink = (value: unknown, { required }: { required?: boolean } = {}): true | string => {
  const s = typeof value === 'string' ? value.trim() : ''
  if (!s) return required ? 'Вкажіть посилання' : true
  if (/\s/.test(s.replace(/^tel:[\d\s()+-]+$/i, 'tel:'))) return 'У посиланні не має бути пробілів (пробіл у назві файлу — скопіюйте посилання з медіатеки кнопкою «Копіювати»)'
  if (/^https?:\/\/[^/?#]+\.[^/?#]+/i.test(s)) return true
  if (/^(mailto:[^@\s]+@[^@\s]+\.[^@\s]+|tel:\+?[\d()-]{3,})$/i.test(s.replace(/\s/g, ''))) return true
  if (/^[/#?]/.test(s) && !/^\/[/\\]/.test(s)) return true
  if (/^\/[/\\]/.test(s)) return `Додайте на початку https: — напр. https://${s.replace(/^[/\\]+/, '')}`
  if (/^mailto:/i.test(s)) return 'Неправильна адреса пошти: потрібно mailto:ім’я@домен, напр. mailto:info@dp-reintegration.gov.ua'
  if (/^tel:/i.test(s)) return 'Неправильний номер: потрібно tel: і цифри, напр. tel:1548 або tel:+380442878165'
  if (/^(www\.)?[\p{L}\d-]+(\.[\p{L}\d-]+)+([/?#]|$)/iu.test(s)) return `Додайте на початку https:// — напр. https://${s.replace(/^\/+/, '')}`
  if (/^https?:\/\//i.test(s)) return 'Неповна адреса сайту: потрібно щось на кшталт https://minre.gov.ua'
  if (/^[a-z][a-z\d+.-]*:/i.test(s)) return 'Таке посилання не дозволене. Потрібне: https://… (інший сайт), /… (сторінка сайту), tel:… або mailto:…'
  return `Сторінка сайту починається з «/» — напр. /${s}`
}

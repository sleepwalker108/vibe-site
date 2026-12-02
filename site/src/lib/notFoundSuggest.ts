// Сторінка «не знайдено» (app/(frontend)/not-found.tsx): «Можливо, ви шукали…» — сторінки й новини, у чиїй адресі
// є слова з адреси, яку відкрили. Найчастіше це старі посилання (з іншого сайту, закладок, листів), де адреса
// трохи інша: обрізана, з помилкою, з іншим закінченням.
import type { Where } from 'payload'
import { getClient, publishedOnly } from './payload'
import { localeQuery } from './i18n'
import type { Locale } from './dictionary'

export type Suggestion = { title: string; href: string; kind: 'page' | 'news' }

// «шум» в адресах, який нічого не каже про зміст
const NOISE = new Set(['html', 'htm', 'php', 'index', 'page', 'news', 'www', 'http', 'https', 'category', 'tag', 'uploads', 'files'])

// слова з останньої частини адреси: /news/pidtrymka-vpo-2025.html → ['pidtrymka', 'vpo', '2025' (числа відкидаємо)]
export const slugWords = (path: string): string[] => {
  let last = path.split('/').filter(Boolean).pop() || ''
  try {
    last = decodeURIComponent(last)
  } catch {}
  const words = last
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 4 && !/^\d+$/.test(w) && !NOISE.has(w))
  // найдовші слова найбільш показові; не більше чотирьох — щоб запит лишався легким
  return [...new Set(words)].sort((a, b) => b.length - a.length).slice(0, 4)
}

export const findSuggestions = async (path: string, locale: Locale, limit = 5): Promise<Suggestion[]> => {
  const words = slugWords(path)
  if (!words.length) return []
  const payload = await getClient()
  const where: Where = { and: [publishedOnly(false)!, { or: words.map((w) => ({ slug: { contains: w } })) }] }
  const [pages, news] = await Promise.all([
    payload.find({ collection: 'pages', where, limit: 20, depth: 0, select: { title: true, slug: true }, ...localeQuery(locale) }),
    payload.find({
      collection: 'news',
      where,
      limit: 20,
      depth: 0,
      sort: '-publishedAt',
      select: { title: true, slug: true },
      ...localeQuery(locale),
    }),
  ])
  const score = (slug: string) => words.filter((w) => slug.toLowerCase().includes(w)).length
  const all = [
    ...pages.docs.map((d) => ({ title: d.title || '', slug: d.slug || '', kind: 'page' as const })),
    ...news.docs.map((d) => ({ title: d.title || '', slug: d.slug || '', kind: 'news' as const })),
  ].filter((d) => d.title && d.slug)
  // більше збігів — вище; за однакової кількості сторінки вище за новини (порядок у списку стабільний)
  return all
    .map((d, i) => ({ ...d, s: score(d.slug), i }))
    // з довгої адреси збіг одного слова — випадковість (напр. лише «pidtrymka»): тоді потрібно хоча б два
    .filter((d) => d.s >= (words.length >= 3 ? 2 : 1))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, limit)
    .map((d) => ({
      title: d.title,
      kind: d.kind,
      href: d.kind === 'news' ? `/news/${encodeURIComponent(d.slug)}` : `/${encodeURIComponent(d.slug)}`,
    }))
}

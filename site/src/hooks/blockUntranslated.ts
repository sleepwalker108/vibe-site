import { APIError, type CollectionBeforeChangeHook } from 'payload'

// Запобіжник для кнопки «Взяти текст з української версії» (LanguagePanel): вона переносить в англійську версію
// український текст із картинками, а редактор замінює абзаци перекладом. Щоб на англійський сайт не потрапили
// неперекладені абзаци, публікацію зупиняємо, поки в англійській версії лишається текст українською.
// Перевіряється будь-яка публікація (й з української вкладки): Payload публікує обидві мови разом.
// Скрипти й публікація за розкладом (без користувача) не перевіряються.

const cyr = (s: string) => (s.match(/[Ѐ-ӿ]/g) || []).length
const lat = (s: string) => (s.match(/[A-Za-z]/g) || []).length
// абзац українською: кирилиці більше, ніж латиниці (поодинокі українські назви в англійському тексті не заважають)
const isUkrainian = (s: string) => cyr(s) >= 3 && cyr(s) > lat(s)

type Node = { type?: string; text?: string; children?: Node[] }
// текст кожного абзацу, заголовка, пункту списку й цитати
const blocks = (node: Node | undefined, out: string[] = []): string[] => {
  if (!node) return out
  if (node.type && ['paragraph', 'heading', 'listitem', 'quote'].includes(node.type)) {
    const parts: string[] = []
    const walk = (n: Node) => {
      if (n.type === 'text' && n.text) parts.push(n.text)
      n.children?.forEach(walk)
    }
    walk(node)
    out.push(parts.join(''))
    if (node.type !== 'listitem') return out // вкладені списки — окремими пунктами
  }
  node.children?.forEach((c) => blocks(c, out))
  return out
}

export const ukrainianLeft = (doc: { title?: unknown; excerpt?: unknown; content?: unknown }): string[] => {
  const root = (doc.content as { root?: Node } | null | undefined)?.root
  return [String(doc.title || ''), String(doc.excerpt || ''), ...blocks(root)].map((s) => s.trim()).filter(isUkrainian)
}

export const blockUntranslated =
  (collection: 'news' | 'pages'): CollectionBeforeChangeHook =>
  async ({ data, originalDoc, req }) => {
    if (!req.user || data?._status !== 'published') return data
    let en: Record<string, unknown> | null = null
    if (req.locale === 'en') en = data
    else if (originalDoc?.id) {
      en = (await req.payload
        // без req: інакше Payload перемкне мову всього збереження (див. requireUkrainianTitle.ts)
        .findByID({ collection, id: originalDoc.id, locale: 'en', fallbackLocale: false as never, draft: true, depth: 0, overrideAccess: true })
        .catch(() => null)) as Record<string, unknown> | null
    }
    if (!en) return data
    const left = ukrainianLeft(en)
    if (!left.length) return data
    // у повідомленні немає ком: Payload ділить його по комах на окремі рядки (кома в уривку — схожим знаком ‚)
    const sample = left[0].length > 90 ? `${left[0].slice(0, 90)}…` : left[0]
    const more = left.length > 1 ? ` (і ще місць: ${left.length - 1})` : ''
    throw new APIError(
      `Англійська версія ще не перекладена — публікацію зупинено. Українською лишилось: «${sample.replace(/,/g, '‚')}»${more}. Перекладіть це у вкладці English (або видаліть) і опублікуйте знову.`,
      400,
      null,
      true,
    )
  }

import fs from 'fs'
import path from 'path'
import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

// Биті посилання в текстах новин і сторінок (знайдено обходом усього сайту 02.12.2026, 1150 посилань):
//  • мертві (сайт minre.gov.ua не відповідає, домени зникли, сторінки й старі PDF видалено) — на збережену
//    копію в Web Archive (web.archive.org); якщо копії немає — посилання прибирається, текст лишається;
//  • посилання на X (Twitter) x.com/minforuadev у кінці новин («…у соцмережах Facebook, Twitter, Telegram») —
//    акаунта більше немає: прибирається разом із комою перед ним, решта соцмереж лишається;
//  • зіпсоване посилання на пошту (supportUHP@uaberries.com) — на mailto:.
// Перелік — src/migrations/files/dead-links.json. Змінюються лише посилання (не текст), напряму в базі:
// і опублікована версія, і остання чернетка; без «Опублікувати» — чужі незавершені чернетки не публікуються.
// Можна запускати повторно: вже замінене посилання вдруге не знаходиться.
const FILE = path.resolve(process.cwd(), 'src/migrations/files/dead-links.json')

type Node = { type?: string; children?: Node[]; text?: string; fields?: { url?: string; linkType?: string } & Record<string, unknown> } & Record<string, unknown>
type Plan = { links: Record<string, string | null>; mailto: Record<string, string> }

const norm = (u: string) => {
  const s = u.trim()
  try {
    return new URL(s).href
  } catch {
    return s
  }
}
const isX = (u: string) => /^https?:\/\/(www\.)?(x|twitter)\.com\/minforuadev\b/i.test(u.trim())

export const fixContent = (content: unknown, plan: Plan): { changed: number; content: unknown } => {
  let changed = 0
  const map = new Map(Object.entries(plan.links).map(([k, v]) => [norm(k), v]))
  const mail = new Map(Object.entries(plan.mailto).map(([k, v]) => [norm(k), v]))
  const fixList = (list: Node[]): Node[] => {
    const out: Node[] = []
    for (let i = 0; i < list.length; i++) {
      const n = list[i]
      if (n && typeof n === 'object' && Array.isArray(n.children)) n.children = fixList(n.children)
      const isLink = n?.type === 'link' || n?.type === 'autolink'
      const url = isLink && n.fields?.linkType !== 'internal' ? String(n.fields?.url || '') : ''
      if (url && isX(url)) {
        // «Facebook, Twitter, Telegram» → «Facebook, Telegram»: прибираємо посилання і кому після нього (або перед ним)
        changed++
        const next = list[i + 1]
        if (next?.type === 'text' && /^\s*,\s*$/.test(next.text || '')) i++
        else {
          const prev = out[out.length - 1]
          if (prev?.type === 'text' && /,\s*$/.test(prev.text || '')) prev.text = (prev.text || '').replace(/,\s*$/, '')
        }
        continue
      }
      // зіпсована адреса (пробіли в назві сайту тощо), а текст посилання — адреса пошти → mailto:
      const linkText = (n?.children || []).map((c) => c.text || '').join('').trim()
      const brokenUrl = !!url && (/\s|%20/.test(url.replace(/^\s+|\s+$/g, '')) || (() => { try { new URL(url.trim()); return false } catch { return true } })())
      const emailText = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(linkText)
      if (url && (mail.has(norm(url)) || (brokenUrl && emailText))) {
        n.fields = { ...n.fields, url: mail.get(norm(url)) || `mailto:${linkText}` }
        changed++
      } else if (url && map.has(norm(url))) {
        const to = map.get(norm(url))
        changed++
        if (to) n.fields = { ...n.fields, url: to, newTab: true }
        else {
          // копії немає — лишаємо сам текст посилання
          out.push(...(n.children || []))
          continue
        }
      }
      out.push(n)
    }
    return out
  }
  const c = content as { root?: Node } | null
  if (c?.root?.children) c.root.children = fixList(c.root.children)
  return { changed, content: c }
}

const TABLES = [
  { table: 'news_locales', col: 'content', where: sql`1 = 1` },
  { table: 'pages_locales', col: 'content', where: sql`1 = 1` },
  // остання версія (те, що відкривається в адмінці) та опубліковані версії
  { table: '_news_v_locales', col: 'version_content', where: sql`_parent_id IN (SELECT id FROM _news_v WHERE latest = 1 OR version__status = 'published')` },
  { table: '_pages_v_locales', col: 'version_content', where: sql`_parent_id IN (SELECT id FROM _pages_v WHERE latest = 1 OR version__status = 'published')` },
] as const

export async function up({ db, payload }: MigrateUpArgs): Promise<void> {
  await db.run(sql`PRAGMA busy_timeout = 30000`)
  const plan = JSON.parse(fs.readFileSync(FILE, 'utf8')) as Plan
  let rows = 0
  let links = 0
  for (const { table, col, where } of TABLES) {
    const list = (await db.all(
      sql`SELECT id, ${sql.raw(col)} AS c FROM ${sql.raw(table)} WHERE ${where} AND (${sql.raw(col)} LIKE '%"url"%')`,
    )) as { id: number; c: string | null }[]
    for (const r of list) {
      if (!r.c) continue
      let parsed: unknown
      try {
        parsed = JSON.parse(r.c)
      } catch {
        continue
      }
      const { changed, content } = fixContent(parsed, plan)
      if (!changed) continue
      await db.run(sql`UPDATE ${sql.raw(table)} SET ${sql.raw(col)} = ${JSON.stringify(content)} WHERE id = ${r.id}`)
      rows++
      links += changed
    }
  }
  payload.logger.info(`Биті посилання: виправлено ${links} у ${rows} записах (тексти новин і сторінок, з версіями)`)
}

export async function down(_args: MigrateDownArgs): Promise<void> {
  // повертати мертві посилання не потрібно
}

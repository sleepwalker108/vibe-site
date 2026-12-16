'use client'
import { useState } from 'react'
import { useDocumentInfo, useForm, useFormFields, useLocale } from '@payloadcms/ui'

const LANGS = [
  { code: 'uk', short: 'UA', name: 'Українська' },
  { code: 'en', short: 'EN', name: 'English' },
] as const

// Блок «Мови» у правій колонці форми: перемикання між українською та англійською версією.
// Працює для новин і сторінок, а також для розділів налаштувань (статистика, річний звіт, мапа).
export const LanguagePanel = () => {
  const { id, collectionSlug, globalSlug } = useDocumentInfo()
  // розділ налаштувань (global) — окремий документ без «id»; англійська версія в ньому є завжди (порожні поля — українською)
  const isGlobal = Boolean(globalSlug)
  const base = isGlobal ? `/admin/globals/${globalSlug}` : `/admin/collections/${collectionSlug}/${id}`
  const locale = useLocale()
  const hasEnglish = useFormFields(([fields]) => Boolean(fields?.hasEnglish?.value))
  const current = locale?.code || 'uk'

  return (
    <div className="lang-panel">
      <style>{CSS}</style>
      <div className="lp-title">Мови</div>
      {!id && !isGlobal ? (
        <p className="lp-note">Спершу збережіть українську версію — тоді з’явиться можливість додати англійську.</p>
      ) : (
        <>
          <ul>
            {LANGS.map((l) => {
              const active = l.code === current
              const exists = l.code === 'uk' || hasEnglish
              return (
                <li key={l.code}>
                  <a
                    className={`lp-row${active ? ' active' : ''}`}
                    href={`${base}?locale=${l.code}`}
                    aria-current={active ? 'page' : undefined}
                  >
                    <span className="lp-code">{l.short}</span>
                    <span className="lp-name">{l.name}</span>
                    <span className={`lp-status${exists ? ' ok' : ''}`}>
                      {active ? 'редагується' : isGlobal ? 'перейти' : exists ? 'є ✎' : '+ додати'}
                    </span>
                  </a>
                </li>
              )
            })}
          </ul>
          {current === 'en' && isGlobal && (
            <p className="lp-note">
              Ви редагуєте англійські тексти. Порожні поля на англійській версії сайту показуються українською. Щоб узяти українські
              тексти за основу: ⋮ угорі праворуч → «Копіювати до локалізації» → з «Українська» в «English». Цифри спільні для обох мов.
            </p>
          )}
          {current === 'en' && !isGlobal && collectionSlug && id && <CopyFromUkrainian collection={collectionSlug} id={id} hasEnglish={hasEnglish} />}
        </>
      )}
    </div>
  )
}

type Rich = { root?: { children?: unknown[] } } | null | undefined
// чи є в тексті хоч щось: літери, картинка, таблиця (порожні абзаци не рахуються)
const hasContent = (c: Rich) =>
  JSON.stringify(c?.root?.children || []).match(/"text":"[^"]*\S|"type":"(upload|table|block|horizontalrule)"/) !== null

// Кнопка «Взяти текст з української версії»: переносить в англійську версію весь український текст разом
// з картинками на їхніх місцях (ті самі файли з медіатеки — без копій), а також заголовок і короткий опис,
// якщо англійських ще немає. Далі лишається замінити абзаци перекладом. Опублікувати, поки лишились абзаци
// українською, не вийде (hooks/blockUntranslated.ts).
const CopyFromUkrainian = ({ collection, id, hasEnglish }: { collection: string; id: string | number; hasEnglish: boolean }) => {
  const { getData } = useForm()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const copy = async () => {
    setError('')
    const cur = getData() as { title?: string; excerpt?: string; content?: Rich }
    if (hasContent(cur.content) && !window.confirm('В англійській версії вже є текст. Замінити його українським текстом із картинками?')) return
    setBusy(true)
    try {
      const r = await fetch(`/api/${collection}/${id}?locale=uk&fallback-locale=none&draft=true&depth=0`, { credentials: 'include' })
      if (!r.ok) throw new Error(`Не вдалося прочитати українську версію (помилка ${r.status})`)
      const uk = (await r.json()) as { title?: string; excerpt?: string; content?: Rich }
      if (!hasContent(uk.content)) throw new Error('В українській версії ще немає тексту.')
      const body: Record<string, unknown> = { content: uk.content }
      // перекладені заголовок і опис не чіпаємо
      if (!cur.title?.trim() && uk.title) body.title = uk.title
      if ('excerpt' in uk && !cur.excerpt?.trim() && uk.excerpt) body.excerpt = uk.excerpt
      const w = await fetch(`/api/${collection}/${id}?locale=en&draft=true&depth=0`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!w.ok) {
        const e = (await w.json().catch(() => null)) as { errors?: { message?: string }[] } | null
        throw new Error(e?.errors?.[0]?.message || `Не вдалося зберегти (помилка ${w.status})`)
      }
      // форма Payload не підхоплює текст, змінений поза нею, — відкриваємо англійську версію заново
      window.location.assign(`/admin/collections/${collection}/${id}?locale=en`)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="lp-copy">
      <button type="button" className="lp-btn" onClick={copy} disabled={busy}>
        {busy ? 'Переношу…' : 'Взяти текст з української версії'}
      </button>
      <p className="lp-note">
        {hasEnglish ? 'Замінить англійський текст українським. ' : 'Англійської версії ще немає. '}
        Текст і картинки з’являться тут на своїх місцях — лишиться замінити абзаци перекладом. Поки лишаються абзаци українською,
        опублікувати не вийде.
      </p>
      {error && <p className="lp-error">{error}</p>}
    </div>
  )
}

const CSS = `
.lp-copy { margin-top: 12px; }
.lp-btn { width: 100%; font: inherit; font-size: 13px; font-weight: 600; padding: 9px 12px; border-radius: 8px; cursor: pointer; border: 1px solid var(--theme-elevation-250); background: var(--theme-elevation-50); color: inherit; }
.lp-btn:hover { background: var(--theme-elevation-100); }
.lp-btn:disabled { opacity: .6; cursor: progress; }
.lp-error { margin: 8px 0 0; font-size: 12px; color: var(--theme-error-500, #c2410c); }
.lang-panel { margin: 0 0 24px; padding: 14px; border: 1px solid var(--theme-elevation-150); border-radius: 10px; }
.lp-title { font-weight: 600; margin-bottom: 8px; }
.lang-panel ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.lp-row { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 8px; text-decoration: none; color: inherit; border: 1px solid transparent; }
.lp-row:hover { background: var(--theme-elevation-50); }
.lp-row.active { border-color: #ffd500; background: var(--theme-elevation-50); }
.lp-code { flex: none; width: 30px; height: 22px; border-radius: 6px; display: grid; place-items: center; font-size: 11px; font-weight: 700; background: var(--theme-elevation-150); }
.lp-row.active .lp-code { background: #ffd500; color: #0a2440; }
.lp-name { flex: 1; }
.lp-status { font-size: 12px; color: var(--theme-elevation-500); white-space: nowrap; }
.lp-status.ok { color: var(--theme-success-500, #2f9e5f); }
.lp-row.active .lp-status { color: inherit; font-weight: 600; }
.lp-note { margin: 10px 0 0; font-size: 12px; line-height: 1.45; color: var(--theme-elevation-600); }
`

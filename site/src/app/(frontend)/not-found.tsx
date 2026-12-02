import Link from 'next/link'
import { headers } from 'next/headers'
import { SiteShell } from '@/components/SiteShell'
import { getClient } from '@/lib/payload'
import { getDict, localeQuery } from '@/lib/i18n'
import { safeHref } from '@/lib/safeHref'
import { findSuggestions } from '@/lib/notFoundSuggest'

// Сторінка «не знайдено» (404) для всього сайту: і коли такої сторінки/новини немає, і коли адреса взагалі
// не відповідає жодному розділу (див. [slug]/[...rest], news/[slug]/[...rest] тощо).
// Що на ній: пошук, «Можливо, ви шукали…» (за словами з адреси — найчастіше це старі посилання),
// розділи з меню сайту й гарячі лінії. Пошуковики її не індексують (Next.js сам додає noindex і код 404).
export default async function NotFound() {
  const { locale, t } = await getDict()
  // адресу передає src/proxy.ts (самій not-found вона не надходить)
  const path = (await headers()).get('x-nartu-path') || ''
  const payload = await getClient()
  const [suggestions, nav, contacts] = await Promise.all([
    findSuggestions(path, locale).catch(() => []),
    payload.findGlobal({ slug: 'navigation', depth: 0, ...localeQuery(locale) }),
    payload.findGlobal({ slug: 'contacts', depth: 0, ...localeQuery(locale) }),
  ])
  // розділи: пункти верхнього рівня меню (пункт без власного посилання веде на свій перший підпункт); лише сторінки сайту
  const sections = (nav.items || [])
    .map((m) => ({ label: m.label, url: m.url || m.children?.find((c) => c.url)?.url || '' }))
    .filter((m) => m.label && m.url.startsWith('/'))
  const hotline = contacts.hotline?.number?.trim()

  return (
    <SiteShell draft={false}>
      <section className="page-head nf-head">
        <div className="wrap">
          <div className="crumbs">
            <Link href="/">{t.breadcrumbHome}</Link> / {t.notFoundTitle}
          </div>
          <p className="nf-code">{t.notFoundCode}</p>
          <h1>{t.notFoundTitle}</h1>
          <p className="nf-lead">{t.notFoundText}</p>
          <form className="search-form" action="/search" role="search">
            <input type="search" name="q" placeholder={t.searchPlaceholder} aria-label={t.searchPlaceholder} />
            <button type="submit">{t.searchButton}</button>
          </form>
        </div>
      </section>

      <div className="wrap nf-body">
        {suggestions.length > 0 && (
          <section className="nf-block" aria-labelledby="nf-maybe">
            <h2 id="nf-maybe">{t.notFoundMaybe}</h2>
            <ul className="nf-list">
              {suggestions.map((s) => (
                <li key={s.href}>
                  <Link href={s.href}>
                    <span className="nf-kind">{s.kind === 'news' ? t.notFoundKindNews : t.notFoundKindPage}</span>
                    {s.title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {sections.length > 0 && (
          <nav className="nf-block" aria-labelledby="nf-sections">
            <h2 id="nf-sections">{t.notFoundSections}</h2>
            <ul className="nf-sections">
              <li>
                <Link href="/">{t.notFoundHome}</Link>
              </li>
              {sections.map((s) => (
                <li key={s.url}>
                  <Link href={safeHref(s.url)}>{s.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
        )}

        <section className="nf-block nf-help" aria-labelledby="nf-help">
          <h2 id="nf-help">{t.notFoundHelp}</h2>
          <p className="nf-phones">
            {hotline && (
              <a href={`tel:${hotline.replace(/[^\d+]/g, '')}`}>
                <b>{hotline}</b> {t.hotline}
              </a>
            )}
            <a href="tel:1648">
              <b>1648</b> {t.hotline}
            </a>
          </p>
        </section>
      </div>
    </SiteShell>
  )
}

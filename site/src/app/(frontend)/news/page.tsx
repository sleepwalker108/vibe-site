import Link from 'next/link'
import type { Where } from 'payload'
import { NewsCard } from '@/components/NewsCard'
import { ListNav } from '@/components/ListNav'
import { NewsFilters } from '@/components/NewsFilters'
import { Pager } from '@/components/Pager'
import { SiteShell } from '@/components/SiteShell'
import { getClient, isDraftMode, publishedOnly } from '@/lib/payload'
import { getDict, localeQuery } from '@/lib/i18n'
import {
  newsSort,
  newsYears,
  parseNewsFilter,
  periodWhere,
  topicCounts,
  topicWhere,
  withParams,
} from '@/lib/newsFilters'
import { redirect } from 'next/navigation'
import type { News } from '@/payload-types'
import { queryWords, searchWhere } from '@/lib/searchText'
import { getTopics } from '@/lib/topics'
import { pageMetadata } from '@/lib/seo'

export const dynamic = 'force-dynamic'
export async function generateMetadata({ searchParams }: Props) {
  const { t } = await getDict()
  const sp = await searchParams
  // відфільтровані списки не індексуємо — у пошуковиках лише сам розділ «Новини»
  const filtered = Object.keys(sp).some((k) => ['q', 'topic', 'year', 'month', 'sort'].includes(k))
  return {
    ...(await pageMetadata({ title: t.news, path: '/news' })),
    ...(filtered ? { robots: { index: false, follow: true } } : {}),
  }
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function NewsPage({ searchParams }: Props) {
  const sp = await searchParams
  const draft = await isDraftMode(sp)
  const { locale, t } = await getDict()
  const page = Math.max(1, Number(sp.page) || 1)
  const q = String(sp.q || '')
    .trim()
    .slice(0, 100)
  const words = queryWords(q)
  const payload = await getClient()
  const topics = await getTopics(payload, locale)
  const filter = parseNewsFilter(sp, topics)

  // усі умови, крім теми (тему додаємо окремо — щоб порахувати новини в кожній темі)
  const base: Where[] = [
    publishedOnly(draft) || {},
    ...periodWhere(filter),
    ...(words.length ? [searchWhere(words)] : []),
  ]
  const [news, counts, years] = await Promise.all([
    payload.find({
      collection: 'news',
      draft,
      where: { and: [...base, ...topicWhere(filter.topic)] },
      sort: newsSort(filter),
      limit: 12,
      page,
      depth: 1,
      // лише те, що потрібно для карток (без повного тексту новин) — запит у кілька разів швидший
      select: {
        title: true,
        slug: true,
        cover: true,
        publishedAt: true,
        topics: true,
        excerpt: true,
      },
      ...localeQuery(locale),
    }),
    topicCounts(payload, base, topics),
    newsYears(payload, [publishedOnly(draft) || {}]),
  ])

  // номер сторінки за межами списку (напр. ?page=999 зі старого посилання) — на останню сторінку з новинами,
  // а не «За цими умовами новин немає», хоча фільтрів не вибрано
  // (кількість рахуємо окремо: з фільтром за темою Payload для сторінки поза межами повертає totalDocs = 0)
  if (!news.docs.length && page > 1) {
    const { totalDocs } = await payload.count({ collection: 'news', where: { and: [...base, ...topicWhere(filter.topic)] }, locale })
    if (totalDocs) {
      const last = Math.ceil(totalDocs / 12)
      redirect(withParams('/news', sp, { page: last > 1 ? last : undefined }))
    }
  }

  return (
    <SiteShell draft={draft}>
      <section className="page-head">
        <div className="wrap">
          <div className="crumbs">
            <Link href="/">{t.breadcrumbHome}</Link> / {t.news}
          </div>
          <h1>{t.news}</h1>
        </div>
      </section>
      <section className="news-list">
        <ListNav className="wrap with-filters">
          <aside className="filters-side" aria-label={t.filters}>
            <NewsFilters
              path="/news"
              sp={sp}
              filter={filter}
              counts={counts}
              years={years}
              t={t}
              topics={topics}
              query={q}
            />
          </aside>
          <div className="filters-main">
            <p className="filter-total" role="status">
              {t.newsCount}: <b>{news.totalDocs}</b>
            </p>
            {news.docs.length ? (
              <div className="news-grid">
                {news.docs.map((n, i) => (
                  // перший ряд (3 картки) видно одразу — його картинки вантажимо без «лінивого» завантаження
                  <NewsCard key={n.id} item={n as News} level={2} locale={locale} eager={i < 3} />
                ))}
              </div>
            ) : (
              <p className="search-note">{t.newsNothing}</p>
            )}
            <Pager
              path="/news"
              sp={sp}
              page={page}
              totalPages={news.totalPages}
              label={t.newsPages}
            />
          </div>
        </ListNav>
      </section>
    </SiteShell>
  )
}

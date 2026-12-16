import type { CollectionConfig } from 'payload'
import { isAdmin, isLoggedIn, publishedOrLoggedIn } from '../access'
import { markEnglish, translationFields } from '../fields/translations'
import { seoFields } from '../fields/seo'
import { fillSearchText, searchTextField } from '../fields/searchText'
import { normalizeHeadings } from '../fields/normalizeHeadings'
import { caseInsensitiveSearch } from '../hooks/caseInsensitiveSearch'
import { auditDelete, auditTrash } from '../hooks/auditLog'
import { autoSlug } from '../fields/autoSlug'
import { requireUkrainianTitle } from '../hooks/requireUkrainianTitle'
import { guardUkrainianFromEnglish } from '../hooks/guardUkrainianFromEnglish'
import { blockUntranslated } from '../hooks/blockUntranslated'

export const Pages: CollectionConfig = {
  slug: 'pages',
  labels: { singular: 'Сторінка', plural: 'Сторінки' },
  trash: true, // видалені сторінки потрапляють у кошик, їх можна відновити
  admin: {
    // список бере з бази лише видимі колонки, а не повні документи (з усім текстом) — розділ відкривається швидше
    enableListViewSelectAPI: true,
    // кнопка «Скасувати» біля збереження/публікації
    components: { edit: { beforeDocumentControls: ['/components/admin/CancelButton#CancelButton'] } },
    useAsTitle: 'title',
    defaultColumns: ['title', 'slug', 'updatedAt', '_status', 'hasEnglish'],
    listSearchableFields: ['title', 'slug'],
    pagination: { defaultLimit: 50 },
    group: 'Контент',
    description: 'Текстові сторінки сайту. Де яка сторінка в меню — дивіться на головній сторінці адмінки («Структура сайту»).',
    preview: (doc) => `/${encodeURIComponent(String(doc?.slug || ''))}`,
    livePreview: {
      url: ({ data }) => `/${encodeURIComponent(data?.slug || '')}?preview=1`,
    },
  },
  versions: { drafts: { autosave: { interval: 1500 } }, maxPerDoc: 50 },
  access: {
    read: publishedOrLoggedIn,
    create: isLoggedIn,
    update: isLoggedIn,
    delete: isAdmin,
  },
  // текст для пошуку по сайту оновлюється під час кожного збереження
  hooks: {
    // пошук в адмінці без різниці великих і малих літер, також по тексту сторінки
    beforeOperation: [caseInsensitiveSearch(true)],
    // заголовки зі старого сайту (h1, h5, h6) — до дозволених h2–h4, інакше сторінку не зберегти
    beforeValidate: [normalizeHeadings(['content'])],
    beforeChange: [requireUkrainianTitle('pages'), guardUkrainianFromEnglish('pages'), blockUntranslated('pages'), markEnglish, fillSearchText(['title', 'content'])],
    // журнал видалень: кошик, відновлення, остаточне видалення (hooks/auditLog.ts)
    afterChange: [auditTrash],
    afterDelete: [auditDelete],
  },
  fields: [
  ...translationFields('pages'),
    // зайві пробіли на початку й у кінці назви прибираємо
    { name: 'title', type: 'text', label: 'Назва', required: true, localized: true, hooks: { beforeValidate: [({ value }) => (typeof value === 'string' ? value.trim() : value)] } },
    { name: 'content', type: 'richText', label: 'Вміст', localized: true },
    {
      name: 'slug',
      type: 'text',
      label: 'Адреса сторінки',
      index: true,
      unique: true,
      admin: {
        position: 'sidebar',
        description: 'Частина адреси після домену. Не змінюйте без потреби — старі посилання перестануть працювати.',
      },
      hooks: {
        beforeValidate: [autoSlug('pages')],
      },
    },
    seoFields(),
    searchTextField,
  ],
}

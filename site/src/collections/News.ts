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

export const News: CollectionConfig = {
  slug: 'news',
  labels: { singular: 'Новина', plural: 'Новини' },
  defaultSort: '-publishedAt',
  trash: true,
  admin: {
    // список бере з бази лише видимі колонки, а не повні документи (з усім текстом) — розділ відкривається швидше
    enableListViewSelectAPI: true,
    // кнопка «Скасувати» біля збереження/публікації
    components: { edit: { beforeDocumentControls: ['/components/admin/CancelButton#CancelButton'] } },
    useAsTitle: 'title',
    defaultColumns: ['title', 'publishedAt', 'topics', '_status', 'hasEnglish'],
    listSearchableFields: ['title', 'slug'],
    pagination: { defaultLimit: 50 },
    group: 'Контент',
    preview: (doc) => `/news/${encodeURIComponent(String(doc?.slug || ''))}`,
    livePreview: {
      url: ({ data }) => `/news/${encodeURIComponent(data?.slug || '')}?preview=1`,
    },
  },
  versions: {
    drafts: {
      autosave: { interval: 1500 }, // зміни видно в попередньому перегляді майже одразу
      schedulePublish: true, // публікація за розкладом
    },
    maxPerDoc: 50,
  },
  access: {
    read: publishedOrLoggedIn,
    create: isLoggedIn,
    update: isLoggedIn,
    delete: isAdmin,
  },
  // текст для пошуку по сайту оновлюється під час кожного збереження
  hooks: {
    // пошук в адмінці без різниці великих і малих літер, також по тексту новини
    beforeOperation: [caseInsensitiveSearch(true)],
    // заголовки зі старого сайту (h1, h5, h6) — до дозволених h2–h4, інакше новину не зберегти
    beforeValidate: [normalizeHeadings(['content'])],
    beforeChange: [requireUkrainianTitle('news'), guardUkrainianFromEnglish('news'), blockUntranslated('news'), markEnglish, fillSearchText(['title', 'excerpt', 'content'])],
    // журнал видалень: кошик, відновлення, остаточне видалення (hooks/auditLog.ts)
    afterChange: [auditTrash],
    afterDelete: [auditDelete],
  },
  fields: [
  ...translationFields('news'),
    // зайві пробіли на початку й у кінці заголовка прибираємо
    { name: 'title', type: 'text', label: 'Заголовок', required: true, localized: true, hooks: { beforeValidate: [({ value }) => (typeof value === 'string' ? value.trim() : value)] } },
    {
      name: 'publishedAt',
      type: 'date',
      label: 'Дата публікації',
      required: true,
      defaultValue: () => new Date().toISOString(),
      admin: { width: '50%', date: { pickerAppearance: 'dayAndTime', displayFormat: 'dd.MM.yyyy HH:mm' } },
    },
    {
      name: 'topics',
      type: 'relationship',
      relationTo: 'topics',
      hasMany: true,
      label: 'Категорії',
      admin: {
        description: 'За категоріями відвідувачі фільтрують новини на сайті й у пошуку. Можна вибрати кілька або створити нову (кнопка «+»). Список категорій — у розділі «Категорії новин».',
      },
    },
    // у виборі з медіатеки — лише картинки (відео як обкладинка не показалось би в картці новини)
    { name: 'cover', type: 'upload', relationTo: 'media', label: 'Обкладинка', filterOptions: { mimeType: { contains: 'image/' } } },
    {
      name: 'video',
      type: 'upload',
      relationTo: 'media',
      label: 'Відео',
      // у виборі з медіатеки — лише відеофайли
      filterOptions: { mimeType: { contains: 'video/' } },
      admin: {
        description: 'MP4 або WebM, бажано до 100 МБ. Показується на початку новини замість обкладинки; обкладинка стає заставкою відео. Відео можна вставити й у сам текст: «Вставити» → «Картинка або файл».',
      },
    },
    {
      name: 'excerpt',
      type: 'textarea',
      label: 'Короткий опис',
      localized: true,
      admin: { description: 'Показується в списку новин. 1–2 речення.' },
    },
    { name: 'content', type: 'richText', label: 'Текст новини', localized: true },
    {
      name: 'slug',
      type: 'text',
      label: 'Адреса сторінки',
      index: true,
      unique: true,
      admin: { position: 'sidebar', description: 'Заповнюється автоматично із заголовка.' },
      hooks: {
        beforeValidate: [autoSlug('news')],
      },
    },
    {
      name: 'legacyUrl',
      type: 'text',
      label: 'Стара адреса на WordPress',
      admin: { position: 'sidebar', readOnly: true, description: 'Для переадресації старих посилань.' },
    },
    seoFields(),
    searchTextField,
  ],
}

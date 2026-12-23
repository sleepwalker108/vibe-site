import type { CollectionConfig } from 'payload'
import { isLoggedIn } from '../access'
import { enqueueVideo } from '../lib/videoOptimize'
import { enqueuePdf } from '../lib/pdfOptimize'
import { caseInsensitiveSearch } from '../hooks/caseInsensitiveSearch'
import { checkUploadName } from '../hooks/checkUploadName'
import { auditDelete, auditTrash } from '../hooks/auditLog'

export const Media: CollectionConfig = {
  slug: 'media',
  labels: { singular: 'Файл', plural: 'Медіатека' },
  trash: true, // видалені файли потрапляють у кошик (на сайті їх уже немає), їх можна відновити
  admin: {
    // список бере з бази лише видимі колонки, а не повні документи (з усім текстом) — розділ відкривається швидше
    enableListViewSelectAPI: true,
    // кнопка «Скасувати» біля збереження/публікації
    components: {
      edit: { beforeDocumentControls: ['/components/admin/CancelButton#CancelButton'] },
      // перемикач «Плитки / Список», фільтр за типом файлу, сортування (як у WordPress)
      beforeListTable: ['/components/admin/MediaGrid#MediaGrid'],
    },
    group: 'Контент',
    useAsTitle: 'filename',
    defaultColumns: ['filename', 'alt', 'mimeType', 'copyLink', 'updatedAt'],
    listSearchableFields: ['filename', 'alt'],
    pagination: { defaultLimit: 50 },
  },
  // тип файлу потрібен списку завжди (кадр для відео в колонці «Назва файлу»), навіть коли колонку сховано
  forceSelect: { mimeType: true },
  hooks: {
    // пошук в адмінці без різниці великих і малих літер
    // + назва завантаженого файлу має відповідати вмісту (hooks/checkUploadName.ts)
    beforeOperation: [checkUploadName, caseInsensitiveSearch()],
    // журнал видалень: кошик, відновлення, остаточне видалення (hooks/auditLog.ts)
    afterDelete: [auditDelete],
    afterChange: [
      auditTrash,
      // новий PDF (або замінений файл) — «швидкий веб-перегляд» у фоні (див. lib/pdfOptimize.ts)
      ({ doc, previousDoc, operation, req }) => {
        if (doc?.mimeType === 'application/pdf' && (operation === 'create' || doc.filename !== previousDoc?.filename)) {
          enqueuePdf(req.payload, doc.id)
        }
        // нове відео (або замінений файл) — стиснення під веб і «швидкий старт» у фоні (див. lib/videoOptimize.ts)
        if (doc?.mimeType?.startsWith('video/') && (operation === 'create' || doc.filename !== previousDoc?.filename)) {
          enqueueVideo(req.payload, doc.id)
        }
        return doc
      },
    ],
  },
  access: {
    // Самі файли (/api/media/file/…) доступні всім — вони на сторінках сайту. А перелік медіатеки через API
    // бачать лише ті, хто увійшов: інакше можна було б знайти файли, завантажені для ще не опублікованих сторінок.
    // (Сайт отримує картинки напряму з бази, без цього переліку.)
    // Відповідь «так/ні» без умови: тоді файл віддається без запиту до бази (умова на кшталт «не в кошику»
    // робила окремий запит на КОЖНУ картинку сайту — сторінки з багатьма картинками вантажились повільніше).
    // відвідувачам — лише сам файл
    read: ({ req }) => {
      if (req.user) return true
      try {
        return new URL(req.url || '', 'http://x').pathname.startsWith('/api/media/file/')
      } catch {
        return false
      }
    },
    create: isLoggedIn,
    update: isLoggedIn,
    delete: isLoggedIn,
  },
  fields: [
    // Блок «Посилання на файл» у правій колонці: копіювати, відкрити, завантажити, де використовується
    {
      name: 'fileLinks',
      type: 'ui',
      admin: { position: 'sidebar', components: { Field: '/components/admin/MediaLinks#MediaLinks' } },
    },
    // Колонка «Посилання» у списку з кнопкою «Копіювати»
    {
      name: 'copyLink',
      type: 'ui',
      label: 'Посилання',
      admin: { components: { Field: false, Cell: '/components/admin/MediaCopyCell#MediaCopyCell' } },
    },
    // вбудоване поле типу файлу — лише українська назва колонки (за нею можна сортувати список)
    { name: 'mimeType', type: 'text', label: 'Тип файлу', admin: { readOnly: true, hidden: true } },
    // вбудоване поле назви файлу — лише вигляд у списку: для відео кадр замість значка; українська назва колонки
    {
      name: 'filename',
      type: 'text',
      label: 'Назва файлу',
      admin: { readOnly: true, hidden: true, components: { Cell: '/components/admin/MediaFilenameCell#MediaFilenameCell' } },
    },
    {
      name: 'alt',
      type: 'text',
      label: 'Опис зображення (для незрячих)',
      admin: { description: 'Коротко: що зображено. Читається програмами екранного доступу.' },
    },
  ],
  upload: {
    // Лише перелічені формати. SVG навмисно не дозволено: SVG-файл може містити скрипт, який виконався б
    // на домені сайту (тобто й адмінки) — так редактор міг би отримати права адміністратора.
    mimeTypes: [
      'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif',
      'application/pdf',
      // документи Word і Excel (браузер їх не виконує — лише завантажує)
      'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'video/mp4', 'video/webm',
    ],
    // Картинки (JPG, PNG…) під час завантаження автоматично перетворюються на WebP — у 2–5 разів легші,
    // сторінки вантажаться швидше. PDF, відео й SVG не змінюються.
    formatOptions: { format: 'webp', options: { quality: 82 } },
    // Файли кешуються в браузері: повторне відкриття PDF чи картинки — без нового завантаження.
    // private — лише в браузері відвідувача (не в проміжних кешах: видалений у кошик файл не «залипне» для інших);
    // година свіжості + ще доба, коли браузер показує збережену копію одразу й тихо оновлює її у фоні.
    modifyResponseHeaders: ({ headers }) => {
      headers.set('Cache-Control', 'private, max-age=3600, stale-while-revalidate=86400')
      return headers
    },
    imageSizes: [
      { name: 'card', width: 800, formatOptions: { format: 'webp', options: { quality: 80 } } },
      { name: 'wide', width: 1600, formatOptions: { format: 'webp', options: { quality: 82 } } },
    ],
  },
}

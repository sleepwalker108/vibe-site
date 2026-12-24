// Адреса, з якої працюють в адмінці. Від неї залежить захист входу:
//   • cookie входу передається лише через https (її не можна перехопити в незахищеній мережі);
//   • запити з cookie входу приймаються лише зі сторінок цього сайту (не з чужих сайтів і сусідніх піддоменів).
// На сервері за замовчуванням — справжня адреса сайту. Вхід за IP-адресою через http тому не працює; якщо він колись
// знадобиться (напр. домен недоступний), у .env вкажіть NEXT_PUBLIC_SERVER_URL=http://IP і запустіть
// sudo FORCE=1 nartu-update.
export const ADMIN_ORIGIN = (
  process.env.NEXT_PUBLIC_SERVER_URL ||
  (process.env.NODE_ENV === 'production' ? process.env.NEXT_PUBLIC_SITE_URL || 'https://dp-reintegration.gov.ua' : '')
).replace(/\/$/, '')

export const ADMIN_HTTPS = ADMIN_ORIGIN.startsWith('https://')

// «Ловець» адрес, яким не відповідає жоден розділ (напр. /a/b/c, /news/x/y, /search/x): лише показує сторінку
// «не знайдено» сайту (app/(frontend)/not-found.tsx) з шапкою й підвалом. Без нього Next.js показував
// свою стандартну англійську сторінку «404: This page could not be found» без оформлення сайту.
// Підключається файлами [...rest]/page.tsx у розділах: export { default, generateMetadata } from '@/lib/notFoundRoute'
import { notFound } from 'next/navigation'
import { notFoundMetadata } from './seo'

export const generateMetadata = notFoundMetadata

export default function NotFoundRoute(): never {
  notFound()
}

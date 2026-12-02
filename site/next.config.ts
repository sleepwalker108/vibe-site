import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

const nextConfig: NextConfig = {
  // окрема папка збірки (напр. для перевірки збірки, поки працює режим розробки)
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // не повідомляємо, на чому зроблено сайт (заголовок X-Powered-By)
  poweredByHeader: false,
  // база «IP → країна» для статистики читає свої файли з власної папки — не вбудовуємо її в збірку
  serverExternalPackages: ['geoip-country'],
  // Захисні заголовки для всіх сторінок і файлів
  async headers() {
    return [
      // Картинки оформлення (емблема, герб, фон шапки, логотипи) браузер зберігає на тиждень і ще добу показує
      // збережену копію, тихо оновлюючи її у фоні, — без запиту до сервера на кожному переході між сторінками
      {
        source: '/img/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=86400' }],
      },
      // Файли шрифту: у назві є версія (manrope-v23-…), тож їх можна зберігати в браузері рік
      {
        source: '/fonts/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/favicon.ico',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=86400' }],
      },
      {
        source: '/:path*',
        headers: [
          // браузер не «вгадує» тип файлу (напр. не виконає завантажений файл як скрипт)
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          // сайт і адмінку не можна вбудувати в чужу сторінку (захист від «клікджекінгу»)
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'",
          },
          // іншим сайтам передаємо лише домен, без повної адреси сторінки
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // сайту не потрібні камера, мікрофон, геолокація
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
          // HSTS: браузер, який хоч раз відкрив сайт через https, далі пів року відкриває його лише через https
          // (не можна непомітно підмінити сторінку чи перехопити вхід в адмінку через незахищене http).
          // Через http браузери цей заголовок ігнорують — доступ за IP усередині мережі не зачіпається.
          // Без includeSubDomains: інші сайти на піддоменах не зачіпаємо.
          { key: 'Strict-Transport-Security', value: 'max-age=15552000' },
          // сторінки, відкриті з нашого сайту в новій вкладці, не отримують доступу до вікна сайту (і навпаки)
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          // заборона старим плагінам (Flash/PDF у Acrobat) читати дані сайту
          { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
        ],
      },
    ]
  },
  images: {
    localPatterns: [
      {
        pathname: '/api/media/file/**',
      },
    ],
  },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })

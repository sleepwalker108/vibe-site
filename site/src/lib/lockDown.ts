// Загальний запобіжник прав доступу для всіх розділів сайту, теперішніх і майбутніх.
// Хоч би що було написано в правилах окремого розділу, без входу в адмінку не можна нічого створювати, змінювати
// чи видаляти, а службові адреси API закриті, якщо їх явно не дозволено нижче.
// Перевіряється автоматично перед кожною збіркою: src/scripts/check-access.ts
import type { Access, Config, Endpoint } from 'payload'

// Службові адреси, які справді потрібні відвідувачам (метод і шлях)
export const PUBLIC_ENDPOINTS = ['get /media-frame/:filename']

const WRITE = ['create', 'update', 'delete', 'unlock', 'readVersions'] as const

const signedIn =
  (rule?: unknown): Access =>
  (args) => {
    if (!args.req.user) return false
    return typeof rule === 'function' ? (rule as Access)(args) : true
  }

const guardEndpoint = (e: Endpoint): Endpoint =>
  PUBLIC_ENDPOINTS.includes(`${e.method} ${e.path}`)
    ? e
    : { ...e, handler: (req) => (req.user ? e.handler(req) : Response.json({ error: 'Потрібно увійти в адмінку' }, { status: 401 })) }

const guardAccess = (access: Record<string, unknown> | undefined) => ({
  ...access,
  ...Object.fromEntries(WRITE.map((op) => [op, signedIn(access?.[op])])),
})

export const lockDown = (config: Config): Config => ({
  ...config,
  // перелік для перевірки check-access.ts
  custom: { ...config.custom, ownEndpoints: config.endpoints?.map((e) => `${e.method} ${e.path}`) || [] },
  collections: config.collections?.map((c) => ({
    ...c,
    access: guardAccess(c.access as Record<string, unknown>),
    endpoints: Array.isArray(c.endpoints) ? c.endpoints.map((e) => guardEndpoint(e as Endpoint)) : c.endpoints,
  })) as Config['collections'],
  globals: config.globals?.map((g) => ({
    ...g,
    access: {
      ...g.access,
      update: signedIn(g.access?.update),
      readVersions: signedIn(g.access?.readVersions),
      // відвідувачам — лише опубліковане, без чернеток (…/api/globals/…?draft=true)
      ...(typeof g.versions === 'object' && g.versions.drafts
        ? {
            read: ((args) => {
              if (args.req.user) return g.access?.read ? g.access.read(args) : true
              return { _status: { equals: 'published' } }
            }) as Access,
          }
        : {}),
    },
    endpoints: Array.isArray(g.endpoints) ? g.endpoints.map((e) => guardEndpoint(e as Endpoint)) : g.endpoints,
  })) as Config['globals'],
  endpoints: config.endpoints?.map(guardEndpoint),
})

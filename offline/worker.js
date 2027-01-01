// The service worker that plays a game without internet. `index.js` fills in what this version of the game is made of,
// and publishes it as /offline.js.
// The network always goes first, and the copy only steps in when it fails, so nobody online ever sees an old page.

/** `version`, and where to find each page and the hash of each file. None when offline play is switched off. */
const GAME = /* GAME */ null

const OURS = 'stubworks-offline-'
const copies = async () => (await caches.keys()).filter((name) => name.startsWith(OURS))

if (GAME) {
  const { pages, files } = GAME
  const MINE = OURS + GAME.version
  const HOME = Object.keys(pages).find((page) => !page.endsWith('/*'))
  // Pages that came from the copy get the rest from it too, so that they are never half old and half new.
  const away = new Set()

  const hash = async (body) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', body)).slice(0, 8), (byte) => byte.toString(16).padStart(2, '0')).join('')

  /** Puts a file in the copy, if it's exactly the one that this version was built with. */
  async function keep(cache, path) {
    // From the version before, from what the page has just loaded, or from the site.
    for (const source of [() => caches.match(path, { ignoreVary: true }), () => fetch(path), () => fetch(path, { cache: 'reload' })]) {
      const found = await source()
      if (!found?.ok) continue
      const body = await found.arrayBuffer()
      if (await hash(body) !== files[path]) continue
      const headers = new Headers(found.headers)
      for (const name of ['Content-Encoding', 'Content-Length']) headers.delete(name)
      return cache.put(path, new Response(body, { headers }))
    }
    throw new Error(`${path} isn't the one from this version`)
  }

  /** Keeps all of this version or nothing, one file at a time so that the game goes first. */
  async function keepAll() {
    try {
      const cache = await caches.open(MINE)
      for (const path in files) await keep(cache, path)
    } catch (error) {
      await caches.delete(MINE)
      throw error
    }
    await skipWaiting()
  }

  /** The last two others stay too, for games that are still open. After going back a version, the newest isn't the one before this. */
  async function tidy() {
    const others = (await copies()).filter((name) => name !== MINE)
    await Promise.all(others.slice(0, -2).map((name) => caches.delete(name)))
  }

  const kept = async (path) => await caches.match(path, { cacheName: MINE, ignoreVary: true }) ?? caches.match(path, { ignoreVary: true })

  function pageAt(path) {
    const at = path.replace(/(.)\/$/, '$1')
    return pages[Object.keys(pages).find((page) => page === at || (page.endsWith('/*') && at.startsWith(page.slice(0, -1))))]
  }

  async function open(event, path) {
    try {
      return await fetch(event.request)
    } catch (error) {
      const page = pageAt(path), copy = page && await kept(page)
      if (copy) {
        away.add(event.resultingClientId)
        return copy
      }
      if (path === '/' && HOME) return Response.redirect(HOME)
      throw error
    }
  }

  async function load(event, path) {
    const first = away.has(event.clientId) && await kept(path)
    if (first) return first
    let answer, failure
    try {
      answer = await fetch(event.request)
      if (answer.ok) return answer
    } catch (error) {
      failure = error
    }
    const copy = await kept(path) ?? answer
    if (copy) return copy
    throw failure
  }

  addEventListener('install', (event) => event.waitUntil(keepAll()))
  addEventListener('activate', (event) => event.waitUntil(Promise.all([tidy(), clients.claim()])))
  addEventListener('fetch', (event) => {
    const { request } = event, { origin, pathname } = new URL(request.url)
    if (request.method !== 'GET' || origin !== location.origin) return
    if (request.mode === 'navigate') event.respondWith(open(event, pathname))
    // A game that is still open may ask for a file of the version before, which has a hash in its name.
    else if (pathname in files || /-[\w-]{8}\.\w+$/.test(pathname)) event.respondWith(load(event, pathname))
  })
} else {
  // It takes the place of the one that was there, clears every copy and goes away.
  addEventListener('install', () => skipWaiting())
  addEventListener('activate', (event) => event.waitUntil((async () => {
    for (const name of await copies()) await caches.delete(name)
    await registration.unregister()
  })()))
}

import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, extname, join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import playwright from 'playwright'
import { offline } from '../offline/index.js'
import { fileFor } from '../perf/serve.js'

const folder = mkdtempSync(join(tmpdir(), 'offline-'))
after(() => rmSync(folder, { recursive: true, force: true }))

const PAGES = { '/play': 'play/index.html', '/levels/*': 'level.html' }

/** Builds a little game in which everything says which version it is from, as Vite would. */
function build(name, version, options = {}, more = {}) {
  const dist = join(folder, name)
  const script = `assets/play-${version}${version}${version}${version}${version}${version}${version}${version}.js`, later = script.replace('play', 'later')
  const files = {
    'index.html': '<body>home</body>',
    'privacy.html': '<body>privacy</body>',
    'play/index.html': `<body><img src="/look.svg"><script type="module" src="/${script}"></script></body>`,
    'level.html': `<body>level ${version}</body>`,
    [script]: `globalThis.version = '${version}'; globalThis.later = () => import('./${later.slice(7)}').then((it) => it.default)`,
    [later]: `export default '${version}'`,
    'look.svg': `<svg xmlns="http://www.w3.org/2000/svg"><title>${version}</title></svg>`,
    'home.webp': 'large',
    ...more,
  }
  rmSync(dist, { recursive: true, force: true })
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dist, file)), { recursive: true })
    writeFileSync(join(dist, file), text)
  }
  const plugin = offline({ pages: PAGES, ...options })
  plugin.configResolved({ root: folder, build: { outDir: name } })
  plugin.writeBundle.handler()
  return dist
}

const kept = (dist) => Object.keys(JSON.parse(readFileSync(join(dist, 'offline.js'), 'utf8').match(/const GAME = (.*)/)[1]).files)

test('a copy holds the pages and everything that they lead to, and nothing else', () => {
  const dist = build('contents', 'a', {}, {
    'play/index.html': '<head><link href="/assets/a.css" rel="stylesheet"><meta content="https://game.example/share.png"></head><body><a href="/privacy.html">Privacy</a></body>',
    'assets/a.css': '@font-face { src: url(./font.woff2), url(./font.woff) } a { background: url("/my picture.webp") } b { background: url(/back.webp) } /*# sourceMappingURL=a.css.map */',
    'assets/font.woff2': 'font', 'assets/font.woff': 'font', 'assets/a.css.map': 'large', 'offline.js': 'of the build before', 'back.webp': 'back', 'share.png': 'large',
  })
  assert.deepEqual(kept(dist), ['/assets/a.css', '/assets/font.woff2', '/back.webp', '/level.html', '/play/index.html'])
})
test('files that the code puts a name together for are kept when they are listed', () => {
  const dist = build('also', 'a', { also: ['home.webp'] })
  assert.ok(kept(dist).includes('/home.webp'))
})
test('a page of its own under a shared address starts a copy, and is not kept', () => {
  const dist = build('own', 'a', {}, { 'levels/first.html': '<body>first</body>' })
  assert.match(readFileSync(join(dist, 'levels/first.html'), 'utf8'), /offline\.js/)
  assert.doesNotMatch(readFileSync(join(dist, 'privacy.html'), 'utf8'), /offline\.js/)
  assert.equal(kept(dist).includes('/levels/first.html'), false)
})
test('a build fails when something that should work offline is missing', () => {
  assert.throws(() => build('missing', 'a', { pages: { '/play': 'game.html' } }), /game\.html/)
  assert.throws(() => build('missing', 'a', { also: ['gone.webp'] }), /gone\.webp/)
})

// BROWSER=firefox or webkit tries another one that Playwright has installed.
const { BROWSER = 'chromium' } = process.env

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml' }

describe('in a browser', { concurrency: true }, () => {
  let browser, games = 0
  before(async () => {
    browser = await playwright[BROWSER].launch(BROWSER === 'chromium' ? { channel: 'chrome', args: ['--mute-audio'] } : {})
  })
  after(() => browser?.close())

  /** A game on a site of its own, whose internet can be cut, and a player's browser. */
  async function open(t) {
    const name = `game-${++games}`, live = join(folder, name)
    let server, port = 0
    const game = {
      asked: [], live,
      publish(version, options) {
        rmSync(live, { recursive: true, force: true })
        cpSync(build(`${name}-next`, version, options), live, { recursive: true })
      },
      connect: () => new Promise((resolve) => {
        server = createServer((request, response) => {
          const { pathname } = new URL(request.url, 'http://game')
          game.asked.push(pathname)
          const file = fileFor(pathname, live, [{ source: '/levels/:id', destination: '/level' }])
          response.writeHead(file ? 200 : 404, { 'Content-Type': TYPES[extname(file ?? '')] ?? 'text/plain', 'Cache-Control': 'public, max-age=0, must-revalidate' })
          response.end(file && readFileSync(file))
        })
        server.listen(port, '127.0.0.1', () => { port = server.address().port; resolve() })
      }),
      disconnect: () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections() }),
      visit: (path, on = page, host = 'game.localhost') => on.goto(`http://${host}:${port}${path}`),
      copies: () => page.evaluate(() => caches.keys()),
      /** Waits until this is true in the page. */
      async until(check, argument) {
        for (const end = Date.now() + 30_000; !await page.evaluate(check, argument);) {
          assert.ok(Date.now() < end, `still waiting for ${check}`)
          await new Promise((resolve) => setTimeout(resolve, 50))
        }
      },
      /** Waits until the newest version is kept, next to this many others. */
      ready: (others = 0) => game.until(async (others) => {
        const registration = await navigator.serviceWorker.getRegistration()
        return registration?.active?.state === 'activated' && !registration.installing && !registration.waiting && (await caches.keys()).length === others + 1
      }, others),
    }
    game.publish('a')
    await game.connect()
    const context = await browser.newContext(), page = await context.newPage()
    t.after(async () => {
      await context.close()
      if (server.listening) await game.disconnect()
    })
    return { ...game, game, context, page }
  }

  test('a game that was opened once opens, reloads and plays without internet', async (t) => {
    const { context, page, visit, ready, connect, disconnect } = await open(t)
    await visit('/play')
    await ready()
    await disconnect()
    await page.reload()
    assert.equal(await page.evaluate(() => globalThis.later()), 'a', 'also what the first visit did not need yet')
    assert.match(await page.evaluate(async () => (await fetch('/look.svg')).text()), /a/)
    assert.equal(await page.evaluate(() => fetch(location.href.replace('game.', 'old.').replace('/play', '/look.svg'), { mode: 'no-cors' }).then(() => 'answered', () => 'failed')), 'failed', 'another address is not this game')
    assert.equal(await page.evaluate(() => fetch('/', { method: 'HEAD', cache: 'no-store' }).then(() => 'answered', () => 'failed')), 'failed', 'a game can tell that there is no connection')
    await visit('/levels/one?hard')
    assert.equal(await page.innerText('body'), 'level a')
    await visit('/')
    assert.equal(new URL(page.url()).pathname, '/play', 'the homepage is not kept, so it goes on to the game')
    // Firefox gives up on a copy after three pages that fail.
    for (let i = 0; i < 4; i++) {
      assert.equal((await visit('/privacy')).status(), 503)
      assert.match(await page.innerText('main'), /needs an internet connection/)
    }
    await page.getByRole('link', { name: 'Play the game' }).click()
    await page.waitForURL('**/play')
    assert.equal(await page.evaluate(() => globalThis.version), 'a')
    await visit('/privacy')
    await connect()
    await page.evaluate(() => dispatchEvent(new Event('online')))
    await page.getByText('privacy', { exact: true }).waitFor()
    await visit('/')
    assert.equal(await page.innerText('body'), 'home')
  })

  // Playwright's WebKit doesn't let a copy have what the page has loaded.
  test('a copy asks only for what the browser does not have yet, and for each file once', { skip: BROWSER === 'webkit' }, async (t) => {
    const { game, visit, ready } = await open(t)
    await visit('/play')
    await ready()
    const [script, later] = ['play', 'later'].map((name) => `/assets/${name}-aaaaaaaa.js`)
    assert.deepEqual(game.asked.filter((path) => path !== '/favicon.ico').sort(), ['/play', '/look.svg', script, later, '/level', '/offline.js'].sort())
  })

  test('a new version arrives at once, and a game that is open goes on', async (t) => {
    const { context, page, visit, ready, publish, copies, until, disconnect, connect } = await open(t)
    await visit('/play')
    await ready()
    const other = await context.newPage(), version = () => other.evaluate(() => globalThis.version)
    await visit('/play', other)
    await page.evaluate(() => { globalThis.playing = true })
    const update = async (next) => {
      await page.evaluate(async () => { globalThis.before = (await navigator.serviceWorker.getRegistration()).active })
      publish(next)
      await other.reload()
      assert.equal(await version(), next, 'no old page from the copy')
      await until(async () => {
        const { active } = await navigator.serviceWorker.getRegistration()
        return active !== globalThis.before && active?.state === 'activated'
      })
    }
    const played = () => page.evaluate(async () => [globalThis.playing, globalThis.version, await globalThis.later()])

    await update('b')
    assert.deepEqual(await played(), [true, 'a', 'a'])
    await disconnect()
    await other.reload()
    assert.deepEqual(await other.evaluate(async () => [globalThis.version, await globalThis.later(), (await (await fetch('/look.svg')).text()).includes('b')]), ['b', 'b', true])
    await connect()

    await update('a')
    await update('c')
    assert.deepEqual(await played(), [true, 'a', 'a'], 'also after going back a version')
    const [oldest] = await copies()
    await update('d')
    await until(async (oldest) => !(await caches.keys()).includes(oldest), oldest)
    assert.equal((await copies()).length, 3, 'old copies are cleared')
  })

  test('a copy is never made of two versions', async (t) => {
    const { game, page, visit, ready, publish, copies, disconnect } = await open(t)
    await visit('/play')
    await ready()
    const first = await copies()
    publish('b')
    writeFileSync(join(game.live, 'look.svg'), 'of another version')
    game.asked.length = 0
    await page.reload()
    // The page asks for it, and then the copy does.
    while (game.asked.filter((path) => path === '/look.svg').length < 2) await page.waitForTimeout(50)
    await ready()
    await disconnect()
    await page.reload()
    assert.equal(await page.evaluate(() => globalThis.version), 'a', 'the last whole copy still plays')
    assert.deepEqual(await copies(), first)
  })

  test('switching it off clears it on any page, and leaves saves and other caches', async (t) => {
    const { page, visit, ready, publish, until, copies, disconnect } = await open(t)
    await visit('/play')
    await ready()
    await page.evaluate(async () => { localStorage.setItem('save', 'mine'); await caches.open('theirs') })
    publish('b', { off: true })
    await visit('/')
    await until(async () => !(await navigator.serviceWorker.getRegistration()))
    assert.deepEqual(await copies(), ['theirs'])
    assert.equal(await page.evaluate(() => localStorage.getItem('save')), 'mine')
    await visit('/play')
    assert.equal(await page.evaluate(() => globalThis.version), 'b')
    assert.equal(await page.evaluate(async () => !!await navigator.serviceWorker.getRegistration()), false)
    await disconnect()
    await assert.rejects(page.reload())
  })

  test('only the game is copied, and nothing on localhost', async (t) => {
    const { game, page, visit, ready } = await open(t)
    await visit('/')
    await visit('/privacy')
    await page.waitForTimeout(300)
    assert.equal(game.asked.includes('/offline.js'), false, 'only the game itself starts a copy')
    await visit('/play')
    await ready()
    await page.evaluate(() => Promise.allSettled([fetch('/ingest/e'), fetch('/home.webp')]))
    assert.equal(await page.evaluate(async () => !!(await caches.match('/home.webp') ?? await caches.match('/ingest/e') ?? await caches.match('/'))), false)
    game.asked.length = 0
    await visit('/play', page, 'localhost')
    await page.waitForTimeout(300)
    assert.equal(game.asked.includes('/offline.js'), false)
  })
})

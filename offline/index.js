import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { extname, join, posix, resolve } from 'node:path'

const WORKER = new URL('./worker.js', import.meta.url)
// It waits until the page is there, so that the first visit isn't slower. Plain localhost is for development and
// measuring, and a page that was opened from a file has no address to come back to.
const START = `<script>
if (location.protocol === 'https:' || location.hostname.endsWith('.localhost')) addEventListener('load', async () => {
  try { await navigator.serviceWorker?.register('/offline.js') } catch { /* This browser plays online. */ }
})
</script>
`

const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16)
const address = (file) => encodeURI(`/${file}`)

// Other pages are only kept when a game asks for them. Every browser that can keep a copy takes the smaller .woff2 fonts.
const SKIP = ['', '.html', '.woff', '.map']

/** These files, the ones that they name, and the ones that those name in turn. */
function follow(folder, first) {
  const all = new Set(readdirSync(folder, { recursive: true }).map((name) => name.replaceAll('\\', '/')).filter((name) => !SKIP.includes(extname(name)) && name !== 'offline.js'))
  const found = new Set(first)
  for (const file of found) {
    if (!['.html', '.css', '.js'].includes(extname(file))) continue
    for (const name of new Set(readFileSync(join(folder, file), 'utf8').split(/["'`()\s<>=?#]+/))) {
      if (!/\.\w+$/.test(name)) continue
      // Scripts name files from the site's root, or from their own folder.
      for (const path of [posix.join('.', name), posix.join(posix.dirname(file), name)]) if (all.has(path)) found.add(path)
    }
  }
  return [...found].sort()
}

/** Adds the copy to the game that was built in `folder`, and returns the files in it. */
export function addOffline(folder, { pages, also = [], off = false }) {
  const worker = readFileSync(WORKER, 'utf8')
  const publish = (game) => writeFileSync(join(folder, 'offline.js'), worker.replace('/* GAME */ null', () => JSON.stringify(game)))
  if (off) {
    publish(null)
    return []
  }
  const html = [...new Set(Object.values(pages))]
  for (const file of [...html, ...also]) if (!existsSync(join(folder, file))) throw new Error(`There is no ${file} in the built game to keep for offline play.`)
  // An address with a file of its own gets that file from the host, so it starts a copy too.
  const inPages = (file) => {
    const at = `/${file}`.replace(/(\/index)?\.html$/, '')
    return Object.keys(pages).some((page) => page === at || (page.endsWith('/*') && at.startsWith(page.slice(0, -1))))
  }
  const own = readdirSync(folder, { recursive: true }).map((name) => name.replaceAll('\\', '/')).filter((name) => name.endsWith('.html') && inPages(name))
  for (const page of new Set([...html, ...own])) {
    const text = readFileSync(join(folder, page), 'utf8'), end = text.lastIndexOf('</body>')
    if (end < 0) throw new Error(`${page} has no </body>, where offline play starts.`)
    writeFileSync(join(folder, page), text.slice(0, end) + START + text.slice(end))
  }
  const names = follow(folder, [...html, ...also])
  const files = Object.fromEntries(names.map((name) => [address(name), hash(readFileSync(join(folder, name)))]))
  const at = Object.fromEntries(Object.entries(pages).map(([path, page]) => [path, address(page)]))
  publish({ version: hash(JSON.stringify([worker, at, files])), pages: at, files })
  return names
}

export function offline(options) {
  let folder
  return {
    name: 'stubworks-offline',
    apply: 'build',
    configResolved({ root, build }) { folder = resolve(root, build.outDir) },
    writeBundle: {
      order: 'post',
      sequential: true,
      handler() {
        const names = addOffline(folder, options), size = names.reduce((sum, name) => sum + statSync(join(folder, name)).size, 0)
        console.log(options.off ? 'Offline play is switched off.' : `Offline play keeps ${names.length} files, ${(size / 1e6).toFixed(1)} MB before compression. offline.js lists them.`)
      },
    },
  }
}

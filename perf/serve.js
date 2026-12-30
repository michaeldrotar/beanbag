import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.mp4': 'video/mp4', '.woff2': 'font/woff2' }

/** The file for an address, found in the way Vercel does with the game's own vercel.json. */
export function fileFor(path, dist, rewrites = []) {
  const at = (address) => {
    const file = join(dist, normalize(decodeURIComponent(address)))
    return [file, `${file.replace(/[\\/]$/, '')}.html`, join(file, 'index.html')].find((name) => name.startsWith(dist) && existsSync(name) && statSync(name).isFile())
  }
  const rule = rewrites.find(({ source, destination, has }) => !has && destination.startsWith('/') && new RegExp(`^${source.replace(/:\w+/g, '[^/]+')}$`).test(path))
  return at(path) ?? (rule && at(rule.destination))
}

/** Serves a built game on a free port, and returns its address and how to stop. */
export async function serve(folder) {
  const { rewrites } = JSON.parse(readFileSync(join(folder, 'vercel.json')))
  const server = createServer((request, response) => {
    const file = fileFor(new URL(request.url, 'http://localhost').pathname, join(folder, 'dist'), rewrites)
    if (!file) return void response.writeHead(404).end()
    response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' })
    createReadStream(file).pipe(response)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { url: `http://127.0.0.1:${server.address().port}`, stop: () => { server.close(); server.closeAllConnections() } }
}

// Tells how much memory a game itself holds in each of its scenes, and what holds it.
// Usage: node perf/memory.js http://localhost:PORT path/to/perf/scenes.js ["Scene name"]
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { held, listed, megabytes, watch } from './held.js'
import { alone, visit } from './measure.js'

const [url, file, only] = process.argv.slice(2), table = {}
const { default: scenes } = await import(pathToFileURL(resolve(file)))
if (only && !scenes[only]) throw new Error(`Its scenes are ${Object.keys(scenes).join(', ')}`)
for (const [name, scene] of Object.entries(scenes)) {
  if (only && name !== only) continue
  const { kinds, total, largest } = await alone(() => visit(url.replace(/\/$/, ''), scene, [watch], async ({ page, tab }) => {
    // Until whatever only the opening needed has had time to go.
    await page.waitForTimeout(2000)
    return held(page, tab)
  }))
  console.log(`\n${name}: the largest things\n${listed(largest)}`)
  table[name] = Object.fromEntries(Object.entries({ ...kinds, 'total, MB': total }).map(([kind, bytes]) => [kind, +megabytes(bytes).toFixed(1)]))
}
console.table(table)

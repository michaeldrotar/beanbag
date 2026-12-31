import { execFile } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { mkdir, readdir, rm } from 'node:fs/promises'
import { delimiter, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { listed } from './held.js'
import { alone, costliest, measure } from './measure.js'
import { report } from './report.js'
import { serve } from './serve.js'

const env = { ...process.env, PATH: `${dirname(process.execPath)}${delimiter}${process.env.PATH}`, PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '1', GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' }
const run = (command, args, cwd) => promisify(execFile)(command, args, { cwd, env, shell: command !== 'git' && process.platform === 'win32', timeout: 900_000, maxBuffer: 1e8 })
const ADDRESS = /^https?:/

/** The commit that a name stands for in a game's repo on GitHub. */
export async function commitOf(work, game, name = 'main') {
  const source = resolve(work, game, 'source')
  if (!existsSync(source)) await run('git', ['-c', 'core.autocrlf=false', 'clone', '--quiet', '--bare', `https://github.com/michaeldrotar/${game}`, source])
  else await run('git', ['-C', source, 'fetch', '--quiet', '--prune', 'origin', '+refs/heads/*:refs/heads/*'])
  return (await run('git', ['-C', source, 'rev-parse', '--verify', `${name}^{commit}`])).stdout.trim()
}

/** The folder with a version of the game, built once. A readable one keeps the names of its functions. */
async function built(work, game, name, readable) {
  const commit = await commitOf(work, game, name), folder = resolve(work, game, readable ? `${commit}-readable` : commit), done = join(folder, '.built')
  if (!existsSync(done)) {
    console.error(`Building ${game} ${name}`)
    await rm(folder, { recursive: true, force: true, maxRetries: 5 })
    await mkdir(folder, { recursive: true })
    await run('git', ['-c', 'core.autocrlf=false', 'clone', '--quiet', resolve(work, game, 'source'), folder])
    await run('git', ['-C', folder, 'checkout', '--quiet', commit])
    await run('npm', ['ci', '--no-audit', '--no-fund'], folder)
    await run('npm', ['run', 'build'], folder)
    if (readable) await run('npx', ['vite', 'build', '--minify', 'false', '--emptyOutDir', 'false'], folder)
    writeFileSync(done, '')
  }
  return { folder, name: commit.startsWith(name) ? name.slice(0, 7) : name }
}

async function open(work, game, name, readable) {
  if (ADDRESS.test(name)) return { name, url: name.replace(/\/$/, ''), stop() {} }
  const version = await built(work, game, name, readable)
  return { ...version, ...await serve(version.folder) }
}

/**
 * Measures versions of a game in each of its scenes, and gives a report on each scene to `say`.
 * A version is a commit, a branch, or the address of a running copy. The scenes are the newest version's.
 */
export async function compare(work, game, names, { scene: only, scenes: file, runs = 3, profile, say = console.log } = {}) {
  const versions = []
  try {
    for (const name of names) versions.push(await open(work, game, name))
    const scenes = file ?? join(versions.findLast(({ folder }) => folder)?.folder ?? (await built(work, game, 'main')).folder, 'perf', 'scenes.js')
    if (!existsSync(scenes)) throw new Error(`${game} has no perf/scenes.js`)
    const { default: all } = await import(pathToFileURL(resolve(scenes)))
    if (only && !all[only]) throw new Error(`Its scenes are ${Object.keys(all).join(', ')}`)
    for (const [title, scene] of Object.entries(all)) {
      if (only && title !== only) continue
      const results = versions.map(({ name }) => ({ name, runs: [] }))
      // Taking turns, so that whatever else the computer does falls on every version alike.
      for (let i = 0; i < runs; i++) for (const [at, { url }] of versions.entries()) results[at].runs.push((await alone(() => measure(url, scene))).measures)
      say(report(`${game}: ${title}`, results))
      if (profile) for (const name of names) await functions(work, game, scene, name, say)
    }
  } finally {
    versions.forEach(({ stop }) => stop())
  }
}

async function functions(work, game, scene, version, say) {
  const { name, url, stop } = await open(work, game, version, true), file = resolve(work, `${game}-${name}.cpuprofile`.replace(/[^\w.-]+/g, '-'))
  let largest
  try { ({ largest } = await alone(() => measure(url, scene, { profile: file }))) } finally { stop() }
  say([`\n${name}, the functions that take the most time. For all of it, open ${file} in Chrome's Performance panel.`, ...costliest(file).map(({ name: work, share }) => `${share.toFixed(1).padStart(5)}%  ${work}`), `\n${name}, what holds the most memory`, listed(largest)].join('\n'))
}

/** Removes the builds of a game, apart from this commit's. */
export async function tidy(work, game, commit) {
  for (const old of await readdir(resolve(work, game))) if (old !== 'source' && old !== commit) await rm(resolve(work, game, old), { recursive: true, force: true, maxRetries: 5 })
}

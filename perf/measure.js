import { execFile } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { chromium } from 'playwright'
import { held, megabytes, watch } from './held.js'

const run = promisify(execFile)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const MAC = process.platform === 'darwin'
const APPLE = MAC && process.arch === 'arm64'
const SECONDS = 8

// One measurement at a time on this computer, because they share the processor and the graphics card.
const LOCK = join(tmpdir(), 'stubworks-perf')
export async function alone(work) {
  for (let told = false; ; await sleep(1000)) {
    try {
      mkdirSync(LOCK)
      writeFileSync(join(LOCK, 'pid'), String(process.pid))
      break
    } catch {
      try {
        process.kill(+readFileSync(join(LOCK, 'pid'), 'utf8'), 0)
        if (!told) console.error('Waiting for another measurement to finish')
        told = true
      } catch {
        // Whoever had it is gone. A new lock has no number in it for a moment.
        try { if (Date.now() - statSync(LOCK).mtimeMs > 3000) rmSync(LOCK, { recursive: true, force: true }) } catch { /* Someone else cleared it. */ }
      }
    }
  }
  const free = () => rmSync(LOCK, { recursive: true, force: true })
  process.once('exit', free)
  try { return await work() } finally {
    free()
    process.off('exit', free)
  }
}

/** Runs one of the C programs in this folder, built once, and returns what it prints. */
const programs = {}
async function ask(name, args, libraries = []) {
  programs[name] ??= (async () => {
    const program = join(mkdtempSync(join(tmpdir(), 'stubworks-')), name)
    await run('cc', ['-O2', fileURLToPath(new URL(`${name}.c`, import.meta.url)), '-o', program, ...libraries])
    return program
  })()
  return JSON.parse((await run(await programs[name], args.map(String))).stdout)
}

/** Watts used by the whole computer. Only Apple's own chips say. */
async function watts(seconds) {
  if (!APPLE) return void await sleep(seconds * 1000)
  const all = await ask('energy', [seconds], ['-framework', 'CoreFoundation', '-lIOReport'])
  return { gpu: all['GPU Energy'], power: all['GPU Energy'] + all['CPU Energy'] + (all.DRAM0 ?? 0) }
}

/** Counts what the page draws. Counting costs time, so it is off while anything is timed. */
function counters() {
  const count = window.__perf = { draws: 0, frames: 0 }, undo = []
  let last = -1, now = 0, clock
  const real = window.requestAnimationFrame
  const tick = () => { now++; clock = real.call(window, tick) }
  const wrap = (kind, names) => {
    for (const name of kind ? names : []) {
      const draw = kind.prototype[name]
      kind.prototype[name] = function (...args) {
        count.draws++
        if (last !== now) { last = now; count.frames++ }
        return draw.apply(this, args)
      }
      undo.push(() => { kind.prototype[name] = draw })
    }
  }
  const gl = ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']
  count.start = () => {
    tick()
    wrap(window.WebGL2RenderingContext, gl)
    wrap(window.WebGLRenderingContext, gl)
    wrap(window.CanvasRenderingContext2D, ['fill', 'stroke', 'fillRect', 'drawImage', 'fillText', 'strokeText'])
  }
  count.stop = () => {
    cancelAnimationFrame(clock)
    undo.splice(0).forEach((back) => back())
  }
}

/** Opens a scene in the installed Chrome, with `scripts` that run before the game does, and closes it after `work`. */
export async function visit(url, scene, scripts, work) {
  const browser = await chromium.launch({ channel: 'chrome', args: [...(MAC ? ['--use-angle=metal'] : []), '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] })
  try {
    const context = await browser.newContext({ viewport: { width: 1728, height: 1117 }, deviceScaleFactor: 2 })
    // Measuring is not a visit, and the games play without the studio's site.
    await context.route(/\/\/www\.stayputgames\.com|\/ingest\/|posthog/, (route) => route.abort())
    const page = await context.newPage()
    for (const script of scripts) await page.addInitScript(script)
    const tab = await context.newCDPSession(page)
    await page.goto(url + scene.path, { waitUntil: 'load' })
    await scene.enter(page)
    return await work({ browser, page, tab })
  } finally {
    await browser.close()
  }
}

/** Measures a scene once. `profile` is a file for the costliest functions. `largest` is what holds the most memory. */
export function measure(url, scene, { profile } = {}) {
  return visit(url, scene, [counters, watch], async ({ browser, page, tab }) => {
    const root = await browser.newBrowserCDPSession()
    const counted = async () => {
      const read = (step) => page.evaluate((step) => {
        window.__perf[step]()
        return { draws: window.__perf.draws, frames: window.__perf.frames, at: performance.now() }
      }, step)
      const from = await read('start')
      await sleep(2000)
      const to = await read('stop')
      return { frames: to.frames - from.frames, draws: to.draws - from.draws, fps: (to.frames - from.frames) / (to.at - from.at) * 1000 }
    }
    const drawn = await counted()

    await tab.send('Performance.enable')
    const main = async () => (await tab.send('Performance.getMetrics')).metrics.find(({ name }) => name === 'TaskDuration').value
    const processes = async () => (await root.send('SystemInfo.getProcessInfo')).processInfo
    const instructions = async (list) => APPLE ? ask('instructions', list.map(({ id }) => id)) : undefined
    if (APPLE) await instructions([])
    if (profile) {
      await tab.send('Profiler.enable')
      await tab.send('Profiler.start')
    }
    const [before, busy, start] = [await processes(), await main(), performance.now()]
    const ran = await instructions(before)
    const used = await watts(SECONDS)
    const done = await instructions(before)
    const [after, busier, end] = [await processes(), await main(), performance.now()]
    const took = (end - start) / 1000
    if (profile) writeFileSync(profile, JSON.stringify((await tab.send('Profiler.stop')).profile))
    const cpu = after.reduce((sum, { id, cpuTime }) => sum + cpuTime - (before.find((one) => one.id === id)?.cpuTime ?? 0), 0) / took * 100
    const { kinds, total, largest } = await held(page, tab)

    // A game that can still be seen keeps its full rate. Last, because some games pause.
    await page.evaluate(() => {
      document.hasFocus = () => false
      window.dispatchEvent(new Event('blur'))
    })
    await sleep(500)
    const unfocused = await counted()

    // The same Chrome with a blank page shows what everything else on this computer uses.
    await page.goto('about:blank')
    await sleep(2000)
    const rest = used && await watts(4)
    const measures = {
      'frames a second': drawn.fps,
      'without focus': unfocused.fps,
      'draws in a frame': drawn.draws / (drawn.frames || 1),
      'instructions, M a frame': APPLE && drawn.fps ? (done - ran) / took / drawn.fps / 1e6 : undefined,
      'processor, % of a core': cpu,
      'main thread, ms a second': (busier - busy) / took * 1000,
      'graphics, W': used && used.gpu - rest.gpu,
      'all power, W': used && used.power - rest.power,
      'memory, MB': megabytes(total),
      'graphics memory, MB': megabytes(kinds.textures + kinds['render targets'] + kinds.geometry),
      'canvas memory, MB': megabytes(kinds.canvases),
      'sound memory, MB': megabytes(kinds.sound),
      'JavaScript memory, MB': megabytes(kinds['code and objects'] + kinds['raw data']),
    }
    return { measures, largest }
  })
}

/** The functions that took the most time of their own, from a saved profile. */
export function costliest(file, most = 15) {
  const { nodes, samples, timeDeltas, startTime, endTime } = JSON.parse(readFileSync(file))
  const by = new Map(nodes.map((node) => [node.id, node.callFrame])), times = new Map()
  samples.forEach((id, i) => {
    const { functionName, url, lineNumber } = by.get(id), name = `${functionName || '(no name)'} ${url.split('/').pop()}:${lineNumber + 1}`
    times.set(name, (times.get(name) ?? 0) + timeDeltas[i])
  })
  return [...times].filter(([name]) => !name.startsWith('(idle)')).sort((a, b) => b[1] - a[1]).slice(0, most).map(([name, time]) => ({ name, share: time / (endTime - startTime) * 100 }))
}

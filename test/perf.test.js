import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { report, worse } from '../perf/report.js'
import { serve } from '../perf/serve.js'

const folder = mkdtempSync(join(tmpdir(), 'perf-'))
after(() => rmSync(folder, { recursive: true, force: true }))

test('a measure is worse only when it is by a lot, and in every run', () => {
  assert.equal(worse('processor, % of a core', [30, 31, 32], [45, 46, 47]), true)
  assert.equal(worse('processor, % of a core', [30, 31, 48], [45, 46, 47]), false, 'the runs overlap')
  assert.equal(worse('processor, % of a core', [1, 1, 1], [2, 2, 2]), false, 'nobody would notice')
  assert.equal(worse('processor, % of a core', [45, 46, 47], [30, 31, 32]), false, 'it got better')
  assert.equal(worse('frames a second', [60, 60, 60], [40, 41, 42]), true, 'fewer frames are worse')
  assert.equal(worse('memory, MB', [150, 150, 151], [190, 190, 191]), true, 'the game holds more')
  assert.equal(worse('memory, MB', [150, 150, 151], [152, 153, 153]), false, 'a little more is no clear rise')
  assert.equal(worse('graphics, W', [undefined], [undefined]), false, 'this computer has no meter')
})

test('a report compares the first version with the last', () => {
  const text = report('Battle', [{ name: 'old', runs: [{ 'draws in a frame': 100 }] }, { name: 'main', runs: [{ 'draws in a frame': 300 }] }])
  assert.match(text, /draws in a frame\s+100\s+300\s+LOOK: worse/)
  assert.doesNotMatch(text, /graphics/, 'what was not measured is left out')
})

test('a built game is served at the same addresses as on Vercel', async () => {
  mkdirSync(join(folder, 'dist'))
  for (const name of ['home', 'play', 'level']) writeFileSync(join(folder, 'dist', `${name}.html`), name)
  writeFileSync(join(folder, 'secret'), 'secret')
  writeFileSync(join(folder, 'vercel.json'), JSON.stringify({ rewrites: [
    { source: '/', has: [{ type: 'host', value: 'old.example' }], destination: '/moved' },
    { source: '/', destination: '/home' },
    { source: '/play/:id', destination: '/level' },
    { source: '/ingest/(.*)', destination: 'https://elsewhere.example/$1' },
  ] }))
  const { url, stop } = await serve(folder)
  after(stop)
  const get = async (path) => (await fetch(url + path)).text()
  assert.equal(await get('/'), 'home')
  assert.equal(await get('/play'), 'play')
  assert.equal(await get('/play/first-steps'), 'level')
  assert.equal((await fetch(`${url}/ingest/e`)).status, 404)
  assert.equal((await fetch(`${url}/..%2fsecret`)).status, 404)
})

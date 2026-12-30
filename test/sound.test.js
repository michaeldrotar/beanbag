import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { openSound } from '../src/sound.js'

let page, player, refuse
beforeEach(() => {
  page = { hidden: false, focused: true }
  player = { muted: false, background: false }
  refuse = false
  globalThis.window = new EventTarget()
  globalThis.document = Object.defineProperties(new EventTarget(), { hidden: { get: () => page.hidden }, hasFocus: { value: () => page.focused } })
  test.mock.timers.enable({ apis: ['setTimeout'] })
  test.mock.method(performance, 'now', () => clock)
})
afterEach(() => {
  test.mock.restoreAll()
  test.mock.timers.reset()
  delete globalThis.window
  delete globalThis.document
})

let clock = 0
const pass = async (seconds) => { clock += seconds * 1000; test.mock.timers.tick(seconds * 1000); await null; await null }
const go = async (change) => {
  Object.assign(page, change)
  if ('focused' in change) window.dispatchEvent(new Event(change.focused ? 'focus' : 'blur'))
  if ('hidden' in change) document.dispatchEvent(new Event('visibilitychange'))
  await null
}
/** An engine that notes where its volume is told to go. */
class Engine {
  state = 'suspended'; currentTime = 0; heading = []
  createGain() {
    const { heading } = this
    return { gain: { set value(to) { heading.push(to) }, cancelScheduledValues() {}, setTargetAtTime(to) { heading.push(to) }, setValueAtTime(to, at) { heading.settled = { to, at } } } }
  }
  async suspend() { this.state = 'suspended' }
  async resume() { if (refuse) throw new Error('Refused'); this.state = 'running' }
  get loud() { return this.heading.at(-1) === 1 }
}
async function start(rules) {
  const engine = new Engine(), sound = openSound(engine, { audible: () => !player.muted, background: () => player.background, ...rules })
  await null
  return { engine, sound }
}
/** What a player hears, and whether the engine works, once some time has passed. */
const after = async (seconds, { engine, sound }) => { await pass(seconds); return { heard: engine.loud && sound.open, runs: engine.state === 'running' } }

test('a game is heard only while it has the focus', async () => {
  const game = await start()
  assert.deepEqual(await after(0, game), { heard: true, runs: true })
  await go({ focused: false })
  assert.equal(game.engine.loud, false)
  assert.deepEqual(await after(1, game), { heard: false, runs: false })
  await go({ focused: true })
  assert.deepEqual(await after(0, game), { heard: true, runs: true })
  await go({ hidden: true })
  assert.deepEqual(await after(1, game), { heard: false, runs: false })
})

test('with the setting it plays on in the background, unless it is muted', async () => {
  player.background = true
  const game = await start()
  await go({ focused: false })
  assert.deepEqual(await after(60, game), { heard: true, runs: true })
  await go({ hidden: true })
  assert.deepEqual(await after(60, game), { heard: true, runs: true })
  player.muted = true
  game.sound.follow()
  assert.deepEqual(await after(1, game), { heard: false, runs: false })
})

test('muting is silent at once, and rests the engine once the echoes are gone', async () => {
  const game = await start({ linger: () => 3 })
  player.muted = true
  game.sound.follow()
  assert.equal(game.engine.loud, false)
  assert.ok(game.engine.heading.settled.at <= 0.02)
  assert.deepEqual(await after(2.9, game), { heard: false, runs: true })
  assert.deepEqual(await after(0.2, game), { heard: false, runs: false })
  player.muted = false
  game.sound.follow()
  assert.ok(game.engine.heading.settled.at <= 0.2)
  assert.deepEqual(await after(10, game), { heard: true, runs: true })
})

test('coming back before the engine rests keeps it going', async () => {
  const game = await start()
  await go({ focused: false })
  await go({ focused: true })
  assert.deepEqual(await after(10, game), { heard: true, runs: true })
})

test('a game that starts out of sight is silent until the player is there', async () => {
  page.focused = false
  const game = await start()
  assert.deepEqual(await after(1, game), { heard: false, runs: false })
  await go({ focused: true })
  assert.deepEqual(await after(0, game), { heard: true, runs: true })
})

test('a browser that refuses sound is asked again with every press', async () => {
  refuse = true
  const game = await start()
  await pass(0)
  assert.equal(game.sound.blocked, true)
  refuse = false
  window.dispatchEvent(new Event('keydown'))
  assert.deepEqual(await after(0, game), { heard: true, runs: true })
  assert.equal(game.sound.blocked, false)
})

test('a press brings the sound back where nothing told that the player had returned', async () => {
  const game = await start()
  await go({ focused: false })
  await pass(1)
  page.focused = true
  window.dispatchEvent(new Event('pointerdown'))
  assert.deepEqual(await after(0, game), { heard: true, runs: true })
})

test('the engine can stay on for a call to a player who is away, and rests again', async () => {
  const game = await start()
  await go({ focused: false })
  await pass(1)
  await game.sound.stay(7)
  assert.deepEqual(await after(6.9, game), { heard: false, runs: true })
  assert.deepEqual(await after(0.2, game), { heard: false, runs: false })
})

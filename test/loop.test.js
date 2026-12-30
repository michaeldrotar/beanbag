import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { openLoop } from '../src/loop.js'

let now, asked, timers, focused
beforeEach(() => {
  now = 0; asked = []; timers = new Map(); focused = true
  globalThis.document = { hasFocus: () => focused }
  globalThis.requestAnimationFrame = (run) => asked.push(run)
  test.mock.method(globalThis, 'setTimeout', (run, ms) => { const id = {}; timers.set(id, { run, at: now + ms }); return id })
  test.mock.method(globalThis, 'clearTimeout', (id) => timers.delete(id))
})
afterEach(() => {
  test.mock.restoreAll()
  delete globalThis.document
  delete globalThis.requestAnimationFrame
})

/** Shows this many seconds of a screen, with its times rounded to whole milliseconds if asked, as in Safari. */
function show(hz, seconds, round = (ms) => ms) {
  const from = now
  for (let i = 1; i <= Math.round(hz * seconds); i++) {
    now = from + i * 1000 / hz
    for (const [id, { run, at }] of timers) if (at <= now) { timers.delete(id); run() }
    for (const run of asked.splice(0)) run(round(now))
  }
}
/** A loop that notes the times it steps and draws at. */
function watch(rate, wait = () => 0) {
  const steps = [], drawn = []
  const loop = openLoop((at, draws) => { steps.push(at); if (draws) drawn.push(at); return wait() }, rate)
  loop.wake()
  return { loop, steps, drawn }
}
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) <= 1, `${actual} isn't about ${expected}`)

for (const [hz, usual] of [[60, 60], [75, 75], [100, 100], [120, 60], [144, 72], [240, 80]]) {
  for (const round of [(ms) => ms, Math.round]) test(`a screen of ${hz} a second shows ${usual} evenly${round === Math.round ? ', told in whole milliseconds' : ''}`, () => {
    const { drawn } = watch()
    show(hz, 2, round)
    near(drawn.length, usual * 2)
    const gaps = drawn.slice(1).map((at, i) => at - drawn[i])
    assert.ok(Math.max(...gaps) - Math.min(...gaps) <= 1.01)
  })
  test(`with the full rate, a screen of ${hz} shows every frame`, () => {
    const { drawn } = watch({ full: () => true })
    show(hz, 2)
    assert.equal(drawn.length, hz * 2)
  })
  test(`limited in the background, a screen of ${hz} shows 30 and steps as often as before, until the player is back`, () => {
    for (const full of [false, true]) {
      const { steps, drawn } = watch({ full: () => full, limit: () => true })
      show(hz, 1)
      near(drawn.length, full ? hz : usual)
      focused = false
      steps.length = drawn.length = 0
      show(hz, 10)
      near(drawn.length, 300)
      assert.ok(steps.length >= (full ? hz : usual) * 10 - 1)
      focused = true
      drawn.length = 0
      show(hz, 1)
      near(drawn.length, full ? hz : usual)
      asked.length = 0
    }
  })
}

test('without the limit, another window changes nothing', () => {
  const { drawn } = watch()
  focused = false
  show(60, 1)
  assert.equal(drawn.length, 60)
})

test('a still picture costs nothing until it is woken', () => {
  let wait = Infinity
  const { loop, drawn } = watch({}, () => wait)
  show(60, 1)
  assert.equal(drawn.length, 1)
  assert.equal(asked.length + timers.size, 0)
  wait = 0
  loop.wake(); loop.wake()
  show(60, 1)
  assert.equal(drawn.length, 61)
})

test('a picture that can wait is looked at again after that time, or when it is woken', () => {
  const { loop, drawn } = watch({}, () => 250)
  show(60, 1.1)
  assert.ok(drawn.length >= 4 && drawn.length <= 5, `${drawn.length}`)
  drawn.length = 0
  loop.wake()
  show(60, 0.05)
  assert.equal(drawn.length, 1)
})

test('a game that wakes itself goes on, whatever it returned', () => {
  let more = 3
  const { loop, drawn } = watch({}, () => { if (more--) loop.wake(); return Infinity })
  show(60, 1)
  assert.equal(drawn.length, 4)
})

test('an error in one frame does not end the game', () => {
  let bad = true
  const { drawn } = watch({}, () => { if (bad) { bad = false; throw new Error('Oops') } })
  assert.throws(() => show(60, 0.02), /Oops/)
  show(60, 1)
  assert.equal(drawn.length, 61)
})

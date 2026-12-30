import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { BUTTON, openPads } from '../src/pad.js'

let shown, now, asked
beforeEach(() => {
  shown = [null, null]; now = 0; asked = 0
  globalThis.window = new EventTarget()
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => { asked++; return shown } } })
})
afterEach(() => { delete globalThis.window; delete globalThis.navigator })

/** A controller with these buttons held, each fully or this far, and its left stick here. */
const pad = (held = {}, [x, y] = [0, 0], more) => ({
  id: 'Some controller', connected: true, mapping: 'standard', axes: [x, y, 0, 0],
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: (held[i] ?? 0) > 0.1, value: held[i] ?? 0 })), ...more,
})
const plug = (at, gamepad) => { shown[at] = gamepad; window.dispatchEvent(new Event('gamepadconnected')) }
/** Reads 60 times a second for this long, and returns where a menu moved. */
function hold(pads, ms) {
  const moves = []
  for (const end = now + ms; now < end; now += 1000 / 60) { const { moved } = pads.read(now) ?? {}; if (moved) moves.push(moved) }
  return moves
}
const pressed = (pad) => pad.pressed.flatMap((on, i) => on ? [i] : [])

test('a press counts once, however long it lasts', () => {
  const pads = openPads()
  plug(0, pad({ [BUTTON.bottom]: 1 }))
  const first = pads.read(now)
  assert.deepEqual([pressed(first), first.first], [[0], true])
  const second = pads.read(now)
  assert.deepEqual([pressed(second), second.first, second.down[0]], [[], false, true])
  shown[0] = pad()
  pads.read(now)
  shown[0] = pad({ [BUTTON.menu]: 1 })
  assert.deepEqual(pressed(pads.read(now)), [9])
})

test('nobody is asked before there is a controller', () => {
  const pads = openPads()
  asked = 0
  assert.equal(pads.read(now), null)
  assert.deepEqual([asked, pads.connected], [0, false])
})

test('a button that is held while the page opens has to come up first', () => {
  shown[0] = pad({ 0: 1 })
  const pads = openPads()
  assert.deepEqual(pressed(pads.read(now)), [])
  shown[0] = pad()
  pads.read(now)
  shown[0] = pad({ 0: 1 })
  assert.deepEqual(pressed(pads.read(now)), [0])
})

test('the controller that was used last is the one that counts', () => {
  const pads = openPads()
  plug(0, pad({ 0: 1 }, [0, 0], { id: 'One' }))
  assert.equal(pads.read(now).gamepad.id, 'One')
  plug(1, pad({}, [0, 0], { id: 'Two' }))
  assert.equal(pads.read(now).gamepad.id, 'One')
  shown[1] = pad({}, [0.9, 0], { id: 'Two' })
  assert.equal(pads.read(now).gamepad.id, 'Two')
  shown[1] = null
  assert.equal(pads.read(now), null, 'it is gone, though the other is still there')
  assert.equal(pads.connected, true)
})

test('a trigger counts at a light touch, or as far as the game asks', () => {
  const light = openPads(), deep = openPads({ trigger: 0.5 })
  plug(0, pad({ [BUTTON.rightTrigger]: 0.3 }))
  assert.deepEqual([light, deep].map((pads) => pads.read(now).down[7]), [true, false])
  shown[0] = pad({ [BUTTON.rightTrigger]: 0.6 })
  assert.equal(deep.read(now).down[7], true)
})

test('a controller with an unknown layout counts unless the game leaves it out', () => {
  const any = openPads(), known = openPads({ standard: true })
  plug(0, pad({ 0: 1 }, [0, 0], { mapping: '' }))
  assert.equal(any.read(now).down[0], true)
  assert.deepEqual([known.read(now), known.connected], [null, false])
})

for (const [name, held, stick] of [['d-pad', { 13: 1 }, [0, 0]], ['stick', {}, [0.2, 0.8]]]) test(`holding the ${name} moves a menu at once, after a while, and then steadily`, () => {
  const pads = openPads()
  plug(0, pad(held, stick))
  assert.deepEqual(hold(pads, 350), ['down'])
  assert.equal(hold(pads, 650).length, 6)
  assert.equal(pads.read(now).way, 'down')
  shown[0] = pad()
  assert.deepEqual(hold(pads, 1000), [])
})

test('a stick that trembles where it starts to count moves a menu once', () => {
  const pads = openPads()
  plug(0, pad())
  let moves = 0
  for (let i = 0; i < 20; i++) { shown[0] = pad({}, [0.5 + 0.03 * (-1) ** i, 0]); moves += hold(pads, 16).length }
  assert.equal(moves, 1)
})

test('a direction that is held when a menu opens moves nothing until it changes', () => {
  const pads = openPads()
  plug(0, pad({}, [1, 0]))
  hold(pads, 200)
  pads.settle()
  assert.deepEqual(hold(pads, 1000), [])
  shown[0] = pad({}, [0, -1])
  assert.deepEqual(hold(pads, 100), ['up'])
})

test('a page that may not ask for controllers has none', () => {
  navigator.getGamepads = () => { throw new Error('SecurityError') }
  const pads = openPads()
  window.dispatchEvent(new Event('gamepadconnected'))
  assert.equal(pads.read(now), null)
})

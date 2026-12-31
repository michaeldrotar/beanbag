import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PART, lookOf } from '../src/look.js'
import { BUTTON, buttonsOf } from '../src/pad.js'

const XBOX = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)'
const PS5 = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'
const PS4 = 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)'
const PS3 = 'PLAYSTATION(R)3 Controller (STANDARD GAMEPAD Vendor: 054c Product: 0268)'
const PRO = 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)'
const PAIR = 'Joy-Con L+R (STANDARD GAMEPAD Vendor: 057e Product: 200e)'
const LEFT = 'Joy-Con (L) (STANDARD GAMEPAD Vendor: 057e Product: 2006)'
const RIGHT = '057e-2007-Joy-Con (R)'
const OTHER = 'Some controller (Vendor: 1234 Product: 5678)'

/** The four main buttons, the shoulders, the triggers and the two in the middle. */
const NAMES = {
  [XBOX]: 'A B X Y LB RB LT RT View Menu',
  [PS5]: 'Cross Circle Square Triangle L1 R1 L2 R2 Create Options',
  [PS4]: 'Cross Circle Square Triangle L1 R1 L2 R2 Share Options',
  [PS3]: 'Cross Circle Square Triangle L1 R1 L2 R2 Select Start',
  [PRO]: 'B A Y X L R ZL ZR Minus Plus',
  [PAIR]: 'B A Y X L R ZL ZR Minus Plus',
  [LEFT]: 'Bottom Right Left Top L1 R1 L2 R2 Left middle Right middle',
  [RIGHT]: 'Bottom Right Left Top L1 R1 L2 R2 Left middle Right middle',
  [OTHER]: 'Bottom Right Left Top L1 R1 L2 R2 Left middle Right middle',
}

test('every button has the name that is on the controller', () => {
  for (const [id, names] of Object.entries(NAMES)) assert.equal(Object.values(BUTTON).map((n) => lookOf(id)[n].name).join(' '), names, id)
})
test('Nintendo confirms on the right and goes back at the bottom, and all others do the opposite', () => {
  for (const id of [PRO, PAIR, LEFT, RIGHT]) assert.deepEqual(buttonsOf(id), { confirm: BUTTON.right, back: BUTTON.bottom }, id)
  for (const id of [XBOX, PS5, PS4, PS3, OTHER, '']) assert.deepEqual(buttonsOf(id), { confirm: BUTTON.bottom, back: BUTTON.right }, id)
})
test('a picture says the same as the name', () => {
  for (const id of Object.keys(NAMES)) {
    const look = lookOf(id)
    for (const n of Object.values(BUTTON)) assert.match(look[n].picture, new RegExp(`class="glyph[^>]* aria-label="${look[n].name} button"`))
    for (const [part, name] of [['leftStick', 'Left stick'], ['rightStick', 'Right stick'], ['dpad', 'D-pad']]) {
      assert.equal(look[PART[part]].name, name)
      assert.match(look[PART[part]].picture, new RegExp(`class="glyph[^>]* aria-label="${name}"`))
    }
  }
})
test('a picture of a place marks only that place', () => {
  const marked = (n) => lookOf(OTHER)[n].picture.match(/<(?:circle|rect)[^>]*class="on"[^>]*>/g).map((shape) => /x="(\d+)"(?: cy="(\d+)")?/.exec(shape).slice(1).join())
  assert.deepEqual([0, 1, 2, 3, 8, 9].map(marked), [['12,19'], ['19,12'], ['5,12'], ['12,5'], ['2,'], ['13,']])
})

import { BUTTON, buttonsOf } from './pad.js'

export const PART = /** @type {const} */ ({ leftStick: 10, rightStick: 11, dpad: 12 })
const { bottom, right, left, top, leftShoulder, rightShoulder, leftTrigger, rightTrigger, view, menu } = BUTTON

/** @param {string} name @param {string} inside */
const drawn = (name, inside, label = `${name} button`) => ({ name, picture: `<svg class="glyph" viewBox="0 0 24 24" role="img" aria-label="${label}">${inside}</svg>` })
/** @param {string} inside */
const key = (inside) => `<circle class="key" cx="12" cy="12" r="11"/>${inside}`
/** @param {string} text */
const letter = (text, color = '#fff') => drawn(text, key(`<text x="12" y="17.2" fill="${color}">${text}</text>`))
/** @param {string} name @param {string} color @param {string} lines */
const shape = (name, color, lines) => drawn(name, key(`<g stroke="${color}">${lines}</g>`))
/** What is written on a button or next to it. @param {string} name */
const word = (name) => ({ name, picture: `<span class="glyph word" role="img" aria-label="${name} button">${name}</span>` })
/** @param {string} name */
const stick = (name) => drawn(name, `<circle class="rim" cx="12" cy="12" r="11"/><circle class="key" cx="12" cy="12" r="7.5"/><text class="small" x="12" y="15.6" fill="#fff">${name[0]}</text>`, name)
const LINES = '<path d="M7 8.5h10M7 12h10M7 15.5h10"/>'
const PILL = '<rect class="key" x="1" y="5" width="22" height="14" rx="7"/>'

/** @param {string} l @param {string} r @param {string} zl @param {string} zr */
const upper = (l, r, zl, zr) => ({
  [leftShoulder]: word(l), [rightShoulder]: word(r), [leftTrigger]: word(zl), [rightTrigger]: word(zr),
  [PART.leftStick]: stick('Left stick'), [PART.rightStick]: stick('Right stick'),
  [PART.dpad]: drawn('D-pad', '<path class="cross" d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>', 'D-pad'),
})

/** @typedef {import('./look.d.ts').Look} Look */
/** @type {Look} */
const XBOX = {
  ...upper('LB', 'RB', 'LT', 'RT'),
  [bottom]: letter('A', '#7ddc5a'), [right]: letter('B', '#ff7468'), [left]: letter('X', '#6db4ff'), [top]: letter('Y', '#ffd34d'),
  [view]: drawn('View', key('<path d="M9.5 9V6.5h8v6.5H15M6.5 10.5h8V17h-8z"/>')), [menu]: drawn('Menu', key(LINES)),
}
/** @type {Look} */
const NINTENDO = {
  ...upper('L', 'R', 'ZL', 'ZR'),
  [bottom]: letter('B'), [right]: letter('A'), [left]: letter('Y'), [top]: letter('X'),
  [view]: drawn('Minus', key('<path class="bold" d="M7 12h10"/>')), [menu]: drawn('Plus', key('<path class="bold" d="M7 12h10M12 7v10"/>')),
}
/** @type {Look} */
const PS5 = {
  ...upper('L1', 'R1', 'L2', 'R2'),
  [bottom]: shape('Cross', '#8fb8ff', '<path d="M7.5 7.5l9 9M16.5 7.5l-9 9"/>'), [right]: shape('Circle', '#ff8078', '<circle cx="12" cy="12" r="5.2"/>'),
  [left]: shape('Square', '#f0a0dc', '<path d="M7.5 7.5h9v9h-9z"/>'), [top]: shape('Triangle', '#6fe0bd', '<path d="M12 6.3l5.6 9.7H6.4z"/>'),
  [view]: drawn('Create', `${PILL}<path d="M12 8.5v7M7.5 9.5l2 5.5M16.5 9.5l-2 5.5"/>`), [menu]: drawn('Options', PILL + LINES),
}
/** @type {Look} */
const PS4 = { ...PS5, [view]: word('Share'), [menu]: word('Options') }
/** @type {Look} */
const PS3 = { ...PS5, [view]: word('Select'), [menu]: word('Start') }

/** @param {string} name @param {number} x @param {number} y */
const face = (name, x, y) => drawn(name, [[12, 19], [19, 12], [5, 12], [12, 5]].map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="3.6" class="${cx === x && cy === y ? 'on' : 'off'}"/>`).join(''))
/** @param {string} name @param {number} at */
const middle = (name, at) => drawn(name, [2, 13].map((x) => `<rect x="${x}" y="8.5" width="9" height="7" rx="3.5" class="${x === at ? 'on' : 'off'}"/>`).join(''))
/** Where a button is, for controllers that nobody knows what is on. @type {Look} */
const PLACES = {
  ...upper('L1', 'R1', 'L2', 'R2'),
  [bottom]: face('Bottom', 12, 19), [right]: face('Right', 19, 12), [left]: face('Left', 5, 12), [top]: face('Top', 12, 5),
  [view]: middle('Left middle', 2), [menu]: middle('Right middle', 13),
}

/** @type {typeof import('./look.d.ts').lookOf} */
export function lookOf(id) {
  // A single Joy-Con is held on its side, where its letters are elsewhere.
  if (/057e.*200[67]|joy-con \((l|r)\)/i.test(id)) return PLACES
  // Where the right button confirms, it is an A.
  if (buttonsOf(id).confirm === right) return NINTENDO
  if (/054c.*0268|playstation\(r\)3/i.test(id)) return PS3
  if (/054c.*(05c4|09cc)|dualshock/i.test(id)) return PS4
  if (/054c|playstation|dualsense/i.test(id)) return PS5
  return /045e|xbox|xinput/i.test(id) ? XBOX : PLACES
}

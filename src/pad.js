export const BUTTON = /** @type {const} */ ({ bottom: 0, right: 1, left: 2, top: 3, leftShoulder: 4, rightShoulder: 5, leftTrigger: 6, rightTrigger: 7, view: 8, menu: 9 })

const NINTENDOS = /057e|nintendo|joy-con|^pro controller/i
/** @type {typeof import('./pad.d.ts').buttonsOf} */
export const buttonsOf = (id) => NINTENDOS.test(id) ? { confirm: BUTTON.right, back: BUTTON.bottom } : { confirm: BUTTON.bottom, back: BUTTON.right }

/** How far a stick has to go to point somewhere, and how far back to stop. */
const PUSH = 0.5, BACK = 0.35
/** Milliseconds until a direction that is held moves a menu again, and from then on. */
const FIRST = 400, AGAIN = 110

/** Some embedded pages may not ask. */
function gamepads() {
  try { return navigator.getGamepads?.() ?? [] } catch { return [] }
}

/** @param {Gamepad} gamepad */
const seen = (gamepad) => ({
  gamepad, x: 0, y: 0, acts: false, repeats: false, first: true, again: 0,
  down: /** @type {boolean[]} */ ([]),
  pressed: /** @type {boolean[]} */ ([]),
  way: /** @type {import('./pad.d.ts').Way | null} */ (null),
  moved: /** @type {import('./pad.d.ts').Way | null} */ (null),
})
/** @typedef {ReturnType<typeof seen>} Seen */

/** @param {Seen} pad */
function wayOf({ down, x, y, way }) {
  if (down[12]) return 'up'
  if (down[13]) return 'down'
  if (down[14]) return 'left'
  if (down[15]) return 'right'
  if (Math.hypot(x, y) < (way ? BACK : PUSH)) return null
  return Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down'
}

/** @type {typeof import('./pad.d.ts').openPads} */
export function openPads({ trigger = 0, standard = false } = {}) {
  /** @type {(Seen | undefined)[]} */
  const pads = []
  /** @type {Seen | undefined} */
  let used
  // Asking makes garbage, so nobody is asked before there is a controller.
  let near = false

  /** Brings one up to date.
   * @param {Seen} pad @param {Gamepad} gamepad @param {number} now */
  function update(pad, gamepad, now) {
    const { buttons, axes } = gamepad, rested = Math.hypot(pad.x, pad.y) <= PUSH
    pad.acts = false
    pad.gamepad = gamepad
    for (let i = 0; i < buttons.length; i++) {
      const { pressed, value } = buttons[i]
      const down = pressed && ((i !== BUTTON.leftTrigger && i !== BUTTON.rightTrigger) || value >= trigger)
      pad.pressed[i] = down && !pad.down[i]
      pad.down[i] = down
      pad.acts ||= pad.pressed[i]
    }
    pad.x = axes[0] ?? 0
    pad.y = axes[1] ?? 0
    const way = wayOf(pad), turned = way !== pad.way
    pad.moved = turned || now >= pad.again ? way : null
    pad.repeats = !turned && !!pad.moved
    if (turned || pad.moved) pad.again = now + (turned ? FIRST : AGAIN)
    pad.way = way
    pad.acts ||= rested && Math.hypot(pad.x, pad.y) > PUSH
  }
  /** @param {number} now */
  function read(now) {
    if (!near) return null
    const all = gamepads()
    for (let i = 0; i < Math.max(all.length, pads.length); i++) {
      const gamepad = all[i]
      let pad = pads[i]
      if (pad && (!gamepad?.connected || gamepad.id !== pad.gamepad.id)) {
        if (used === pad) used = undefined
        pad = pads[i] = undefined
      }
      if (!gamepad?.connected || (standard && gamepad.mapping !== 'standard')) continue
      if (pad) pad.first = false
      else pad = pads[i] = seen(gamepad)
      update(pad, gamepad, now)
      if (pad.acts || (pad.first && !used)) used = pad
    }
    return used ?? null
  }

  // A button that is held while the page opens has to come up before it counts.
  near = Array.from(gamepads()).some(Boolean)
  read(performance.now())
  window.addEventListener('gamepadconnected', () => { near = true })

  return {
    read,
    get connected() { return near && pads.some(Boolean) },
    settle() { for (const pad of pads) if (pad) pad.again = Infinity },
  }
}

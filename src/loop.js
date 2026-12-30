// Under this many milliseconds after the last frame, the screen's next one is left out. A screen of up to 100 a second
// shows them all, and one of 120 every other. Some browsers tell the time in whole milliseconds, so 120 a second can look like 9.
const GAP = 9.5
// The time between two pictures while the player uses another window, and how early a screen may be for one. Each is due a
// set time after the last was due, not after it was drawn, so that a screen whose rate isn't a multiple of 30 keeps up too.
const LIMITED = 1000 / 30, EARLY = 2
const no = () => false

/** @type {typeof import('./loop.d.ts').openLoop} */
export function openLoop(frame, { full = no, limit = no } = {}) {
  let asked = 0, ran = -Infinity, due = 0
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer
  function ask() {
    timer = undefined
    asked ||= requestAnimationFrame(tick)
  }
  /** @param {number} now */
  function tick(now) {
    asked = 0
    const limited = limit() && !document.hasFocus(), draws = !limited || now >= due - EARLY
    if (now - ran < GAP && !(limited && draws) && !full()) return ask()
    ran = now
    if (draws) due = (limited && now - due < LIMITED ? due : now) + LIMITED
    let wait = 0
    // An error in one frame doesn't end the game.
    try { wait = frame(now, draws) || 0 } finally {
      if (!asked && !timer) {
        if (!wait) ask()
        else if (wait < Infinity) timer = setTimeout(ask, wait)
      }
    }
  }
  return {
    wake() {
      clearTimeout(timer)
      ask()
    },
  }
}

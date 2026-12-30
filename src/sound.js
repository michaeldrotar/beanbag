// Going silent takes 15 ms, just enough not to click. Coming back takes 150.
const HUSH = 0.015, RISE = 0.15
/** Any of these lets a page play sound, in one browser or another. */
const PRESSES = ['pointerdown', 'pointerup', 'click', 'keydown']
/** An engine that was told to go on takes a moment, in milliseconds. */
const MOMENT = 300
/** @param {boolean} away */
const usual = (away) => away ? 0.1 : 3

/** @type {typeof import('./sound.d.ts').openSound} */
export function openSound(context, { audible = () => true, background = () => false, linger = usual } = {}) {
  const out = context.createGain()
  /** @type {boolean | undefined} */
  let open
  /** @type {boolean | undefined} */
  let away
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let resting
  let asked = 0

  function run() {
    return context.resume().catch(() => { asked = -Infinity })
  }
  /** @param {number} seconds */
  function rest(seconds) {
    clearTimeout(resting)
    resting = setTimeout(() => { context.suspend().catch(() => {}) }, seconds * 1000)
  }
  function fade() {
    const { gain } = out, now = context.currentTime, to = open ? 1 : 0, time = open ? RISE : HUSH
    gain.cancelScheduledValues(now)
    gain.setTargetAtTime(to, now, time / 5)
    gain.setValueAtTime(to, now + time)
  }
  function follow() {
    const was = { open, away }
    away = document.hidden || !document.hasFocus()
    open = audible() && (!away || background())
    if (open !== was.open) {
      if (was.open === undefined) out.gain.value = open ? 1 : 0
      else fade()
      if (open) asked = performance.now()
    }
    if (open) {
      clearTimeout(resting)
      if (context.state !== 'running') run()
    } else if (was.open !== false || away !== was.away) rest(linger(away))
  }

  follow()
  for (const type of ['focus', 'blur']) window.addEventListener(type, follow)
  document.addEventListener('visibilitychange', follow)
  // Not every browser tells that the player is back, and most wait for a press before they let a page be heard.
  for (const type of PRESSES) window.addEventListener(type, () => { if (!open || context.state !== 'running') follow() }, true)

  return {
    out, follow,
    get open() { return !!open },
    get blocked() { return !!open && context.state !== 'running' && performance.now() - asked > MOMENT },
    stay(seconds) {
      if (!open) rest(seconds)
      return run()
    },
  }
}

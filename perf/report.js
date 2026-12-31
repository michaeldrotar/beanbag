export const median = (list) => list.toSorted((a, b) => a - b)[Math.floor(list.length / 2)]
const show = (value) => value === undefined ? 'n/a' : Math.abs(value) < 10 ? value.toFixed(1) : value.toFixed(0)
const MORE_IS_BETTER = ['frames a second', 'without focus']
// Below these, a big share is still a difference nobody would notice.
const SMALL = { 'frames a second': 2, 'without focus': 2, 'draws in a frame': 2, 'instructions, M a frame': 2, 'processor, % of a core': 3, 'main thread, ms a second': 10, 'graphics, W': 0.5, 'all power, W': 2, 'memory, MB': 5, 'graphics memory, MB': 5, 'canvas memory, MB': 5, 'sound memory, MB': 3, 'JavaScript memory, MB': 3 }

/** Whether a measure got clearly worse: by over a tenth, by enough to matter, and in every run. */
export function worse(measure, before, after) {
  if ([...before, ...after].some((value) => value === undefined)) return false
  const sign = MORE_IS_BETTER.includes(measure) ? -1 : 1, [a, b] = [before, after].map((list) => list.map((value) => value * sign))
  const more = median(b) - median(a)
  return Math.min(...b) > Math.max(...a) && more > SMALL[measure] && more > Math.abs(median(a)) / 10
}

/** One scene's lines. `versions` is [{ name, runs: [{ measure: value }] }], oldest first. */
export function report(scene, versions) {
  const lines = [`\n${scene}`, ['', ...versions.map(({ name }) => name)]], first = versions[0], last = versions.at(-1)
  for (const measure of Object.keys(SMALL)) {
    const values = versions.map(({ runs }) => runs.map((run) => run[measure]))
    if (values.flat().every((value) => value === undefined)) continue
    lines.push([measure, ...values.map((list) => list.length > 1 ? `${show(median(list))} (${show(Math.min(...list))}–${show(Math.max(...list))})` : show(list[0])), first !== last && worse(measure, values[0], values.at(-1)) ? 'LOOK: worse' : ''])
  }
  return lines.map((line) => typeof line === 'string' ? line : line.map((cell, i) => cell.padEnd(i ? 20 : 26)).join('').trimEnd()).join('\n')
}

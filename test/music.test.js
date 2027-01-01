import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { Composer, Music } from '../src/music.js'

const MAJOR = [0, 2, 4, 5, 7, 9, 11]
const MOOD = { root: 45, mode: MAJOR, scale: [0, 2, 4, 7, 9], bpm: 120, parts: ['open', 'walk', 'song', 'bare', 'full', 'rest'], turns: [[0, 5, 3, 4], [0, 2, 3, 3], [5, 3, 0, 4], [3, 4, 2, 5]] }
const OTHER = { ...MOOD, root: 50, bpm: 60, scale: [0, 3, 5, 7, 10] }

let seed, page
beforeEach(() => {
  seed = 3
  page = { hidden: false }
  globalThis.document = Object.defineProperty(new EventTarget(), 'hidden', { get: () => page.hidden })
  test.mock.method(Math, 'random', () => (seed = (seed * 48271) % 2147483647) / 2147483647)
  test.mock.timers.enable({ apis: ['setInterval'] })
})
afterEach(() => {
  test.mock.restoreAll()
  test.mock.timers.reset()
  delete globalThis.document
})

const write = (bars, heat = 0.5) => {
  const composer = new Composer(MOOD)
  return Array.from({ length: bars }, () => composer.next(heat))
}

test('the music stays in key', () => {
  for (const heat of [0, 1])
    for (const { tones, shift } of write(200, heat))
      for (const { voice, midi } of tones) if (voice !== 'kick' && voice !== 'tick') assert.ok(MAJOR.includes((midi - MOOD.root - shift + 120) % 12), `${voice} ${midi}`)
})

test('it never repeats a section, and changes its instruments with each and its key now and then', () => {
  const bars = write(400), sections = Array.from({ length: 50 }, (_, i) => bars.slice(i * 8, i * 8 + 8))
  const played = sections.map((section) => [...new Set(section.flatMap(({ tones }) => tones.map(({ voice }) => voice)))].sort().join())
  assert.equal(new Set(sections.map((section) => JSON.stringify(section))).size, 50)
  for (let i = 1; i < 50; i++) assert.notEqual(played[i], played[i - 1])
  assert.ok(new Set(bars.map(({ shift }) => shift)).size > 2)
})

test('it fills out as the game gets livelier', () => {
  const notes = (heat) => write(200, heat).reduce((sum, { tones }) => sum + tones.length, 0)
  assert.ok(notes(0.9) > notes(0.1) * 1.3)
})

/** An engine that keeps time, and notes each wave that starts: when, its pitch and how loud it gets. */
class Engine {
  state = 'running'; currentTime = 0; waves = []
  #node(more) { return { context: this, connect(to) { this.to = to }, ...more } }
  #param() { return { value: 0, setValueAtTime(to) { this.value = to }, linearRampToValueAtTime(to) { this.value = to }, exponentialRampToValueAtTime() {} } }
  createGain() { return this.#node({ gain: this.#param() }) }
  createStereoPanner() { return this.#node({ pan: this.#param() }) }
  createOscillator() {
    const { waves } = this, frequency = this.#param()
    return this.#node({ frequency, detune: this.#param(), stop() {}, start(at) { waves.push({ at, hz: Math.round(frequency.value), node: this }) } })
  }
}
function start({ mood = MOOD, loud = () => 1 } = {}) {
  const engine = new Engine(), music = new Music(mood), bars = []
  music.begin(engine, { out: engine.createGain(), loud, perform: (bar, at, beat) => bars.push({ at, beat, chord: bar.chord }) })
  const pass = (seconds, every = 0.1) => { for (let t = 0; t < seconds - 1e-9; t += every) { engine.currentTime += every; test.mock.timers.tick(every * 1000) } }
  return { engine, music, bars, pass }
}
/** The lowest wave of each bell. */
const bells = ({ waves }) => waves.filter((_, i) => i % 3 === 0)
const loudness = ({ node }) => node.to.gain.value * node.to.to.gain.value

test('bars follow each other without a gap, also on a hidden page that seldom gets to write', () => {
  const { bars, pass } = start()
  pass(20)
  page.hidden = true
  document.dispatchEvent(new Event('visibilitychange'))
  pass(20, 1)
  for (let i = 1; i < bars.length; i++) assert.ok(Math.abs(bars[i].at - bars[i - 1].at - 2) < 1e-9)
  assert.ok(bars.at(-1).at > 38)
})

test('nothing is written while the engine rests, and the music goes on where it was', () => {
  const { engine, bars, pass } = start()
  pass(5)
  const { length } = bars
  engine.state = 'suspended'
  test.mock.timers.tick(60_000)
  assert.equal(bars.length, length)
  engine.state = 'running'
  pass(2)
  assert.ok(Math.abs(bars[length].at - bars[length - 1].at - 2) < 1e-9)
})

test('another mood begins with the next bar, and the same one again changes nothing', () => {
  const { music, bars, pass } = start()
  pass(1)
  music.heat = 0.9
  music.play(MOOD)
  assert.equal(music.heat, 0.9)
  music.play(OTHER)
  pass(4)
  assert.deepEqual(bars.slice(0, 2).map(({ beat }) => beat), [0.5, 1])
})

test('bells are on the scale, and a chime rises', () => {
  const { engine, music } = start({ mood: { ...MOOD, root: 57 } })
  for (const degree of [0, 5, -5]) music.note(degree)
  assert.deepEqual(bells(engine).map((bell) => bell.hz), [440, 880, 220])
  engine.waves.length = 0
  music.chime(0, 3)
  const [first, ...rest] = bells(engine)
  assert.ok(rest.every((bell, i) => bell.hz > [first, ...rest][i].hz && bell.at > [first, ...rest][i].at))
})

test('a reply is a note of the chord that is heard', () => {
  const { engine, music, bars, pass } = start()
  pass(5)
  for (let i = 0; i < 8; i++) {
    engine.waves.length = 0
    music.reply(i % 2 === 0)
    pass(0.1)
    const chord = bars.findLast(({ at }) => at <= engine.currentTime - 0.1).chord.slice(0, 3)
    const midi = Math.round(69 + 12 * Math.log2(engine.waves[0].hz / 440))
    assert.ok(chord.some((tone) => (midi - tone) % 12 === 0))
  }
})

test('the same pitch twice at once is one bell', () => {
  const { engine, music } = start()
  music.note(3)
  music.note(3)
  assert.equal(bells(engine).length, 1)
  engine.currentTime += 0.05
  music.note(3)
  assert.equal(bells(engine).length, 2)
})

test('bells and thuds are as loud as the game says, and none start in silence', () => {
  let loud = 1
  const { engine, music } = start({ loud: () => loud })
  music.note(0)
  loud = 0.5
  music.note(1)
  const [whole, half] = bells(engine).map(loudness)
  assert.equal(half, whole / 2)
  engine.waves.length = loud = 0
  music.note(2)
  music.thud()
  assert.equal(engine.waves.length, 0)
})

test('nothing sounds before the music has begun', () => {
  const music = new Music(MOOD)
  assert.doesNotThrow(() => { music.note(1); music.reply(true); music.chime(); music.thud() })
})

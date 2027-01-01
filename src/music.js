/** @typedef {import('./music.d.ts').Mood} Mood */
/** @typedef {import('./music.d.ts').Tone} Tone */
/** @typedef {import('./music.d.ts').Bar} Bar */

/** @type {typeof import('./music.d.ts').hz} */
export const hz = (midi) => 440 * 2 ** ((midi - 69) / 12)
/** @type {typeof import('./music.d.ts').gain} */
export function gain(to, level = 0) {
  const node = to.context.createGain()
  node.gain.value = level
  node.connect(to)
  return node
}
/** @type {typeof import('./music.d.ts').place} */
export function place(to, pan) {
  const node = to.context.createStereoPanner()
  node.pan.value = Math.max(-1, Math.min(1, pan))
  node.connect(to)
  return node
}
/** @type {typeof import('./music.d.ts').wave} */
export function wave(to, shape, frequency, at, end, detune = 0) {
  const node = to.context.createOscillator()
  if (typeof shape === 'string') node.type = /** @type {OscillatorType} */ (shape)
  else node.setPeriodicWave(shape)
  node.frequency.value = frequency
  node.detune.value = detune
  node.connect(to)
  node.start(at)
  node.stop(end)
  return node
}
/** @type {typeof import('./music.d.ts').noise} */
export function noise(to, buffer, at, dur, skip = 0) {
  const node = to.context.createBufferSource()
  node.buffer = buffer
  node.connect(to)
  node.start(at, skip, dur)
}
/** @type {typeof import('./music.d.ts').swell} */
export function swell(level, peak, attack, at, end) {
  level.setValueAtTime(0, at)
  level.linearRampToValueAtTime(peak, at + attack)
  level.exponentialRampToValueAtTime(0.0001, end)
}
/** @type {typeof import('./music.d.ts').hiss} */
export function hiss(context, seconds, loud = 1) {
  const buffer = context.createBuffer(2, context.sampleRate * seconds, context.sampleRate), whole = context.sampleRate * 3.2
  for (const side of [0, 1]) {
    const data = buffer.getChannelData(side)
    for (let i = 0; i < data.length; i++) data[i] = loud * (Math.random() * 2 - 1) * (1 - i / whole) ** 3.2
  }
  return buffer
}
/** @type {typeof import('./music.d.ts').echo} */
export function echo(to, buffer, loud) {
  const room = to.context.createConvolver()
  room.buffer = buffer
  room.connect(to)
  return gain(room, loud)
}

/** The instruments of a section, and how lively the game is when they suit it. @type {Record<import('./music.d.ts').Part, { voices: Tone['voice'][], heat: number }>} */
const PARTS = {
  rest: { voices: ['pad', 'lead'], heat: 0 },
  open: { voices: ['pad', 'pluck'], heat: 0.15 },
  walk: { voices: ['pad', 'bass', 'pluck'], heat: 0.4 },
  song: { voices: ['pad', 'bass', 'lead', 'tick'], heat: 0.55 },
  bare: { voices: ['bass', 'pluck', 'lead', 'kick', 'tick'], heat: 0.7 },
  full: { voices: ['pad', 'bass', 'pluck', 'lead', 'kick', 'tick'], heat: 0.95 },
}
/** Beat patterns for two bars of tune; the gaps matter as much as the notes. */
const TUNES = [
  [0, 1.5, 2, 4, 5.5],
  [0, 1, 2.5, 3, 6],
  [0.5, 1, 2, 3.5, 4],
  [0, 3, 4, 4.5, 5],
  [1, 1.5, 2, 4, 6, 6.5],
  [0, 2, 3, 3.5, 5],
  [0, 0.5, 1.5, 4, 4.5, 5.5],
]
const FIGURES = [
  [0, 2, 1, 3, 2, 4, 3, 1],
  [0, 1, 2, 4, 3, 2, 1, 2],
  [4, 2, 3, 1, 2, 0, 1, 2],
  [0, 3, 1, 4, 2, 3, 0, 1],
  [2, 4, 3, 5, 4, 2, 1, 3],
]
const BASS = [
  [[0, 0, 1.8], [2, 4, 1.6]],
  [[0, 0, 2.6], [3, 4, 0.8]],
  [[0, 0, 1.2], [1.5, 0, 0.8], [2.5, 4, 1.2]],
  [[0, 0, 0.9], [1, 7, 0.8], [2, 4, 0.9], [3, 2, 0.8]],
]
const SHIFTS = [0, 5, -2, 3, -4]
/** Where the fingers begin. */
const HOME = [55, 59, 64, 69]

/** Any of them, but not the same again. @template T @param {readonly T[]} list @param {T} [not] @returns {T} */
function pick(list, not) {
  const from = list.filter((x) => x !== not)
  return from[Math.floor(Math.random() * from.length)]
}

/** @type {typeof import('./music.d.ts').Composer} */
export const Composer = class {
  #mood
  #bar = 0
  #shift = 0
  #part
  /** @type {number[]} */
  #turn = []
  /** @type {number[]} */
  #back = []
  /** @type {{ at: number, step: number }[]} */
  #tune = []
  #figure = FIGURES[0]
  #bass = BASS[0]
  #hand = HOME

  /** @param {Mood} mood */
  constructor(mood) {
    this.#mood = mood
    this.#part = mood.parts[0]
  }

  /** @param {number} heat */
  #section(heat) {
    const { parts, turns } = this.#mood
    if (this.#bar) {
      const far = parts.map((part) => part === this.#part ? Infinity : Math.abs(PARTS[part].heat - heat) + Math.random() * 0.7)
      this.#part = parts[far.indexOf(Math.min(...far))]
    }
    if (this.#bar && this.#bar % 32 === 0) this.#shift = pick(SHIFTS, this.#shift)
    this.#turn = pick(turns, this.#turn)
    this.#back = pick(turns, this.#turn)
    this.#figure = pick(FIGURES, this.#figure)
    this.#bass = pick(BASS, this.#bass)
    let step = pick([2, 4, 5, 7])
    this.#tune = pick(TUNES).map((at) => {
      const t = { at, step }
      step += pick([-2, -1, -1, 1, 1, 2, 3])
      if (step > 9) step -= 4
      if (step < 0) step += 3
      return t
    })
  }

  /** @param {number} heat */
  next(heat) {
    const k = this.#bar % 8
    if (k === 0) this.#section(heat)
    this.#bar++
    const { root, mode } = this.#mood, { voices } = PARTS[this.#part]
    const deg = (k < 4 ? this.#turn : this.#back)[k % 4]
    /** A step of the mode, counted from the key's root. @param {number} step */
    const at = (step) => root + this.#shift + 12 * Math.floor(step / 7) + mode[((step % 7) + 7) % 7]
    const chord = [0, 2, 4, k % 2 ? 8 : 6].map((s) => at(deg + s))
    /** @type {Tone[]} */
    const tones = []
    /** @param {Tone['voice']} voice @param {number} midi @param {number} t @param {number} len @param {number} vel */
    const add = (voice, midi, t, len, vel, pan = 0) => tones.push({ voice, midi, at: t, len, vel: vel * (0.85 + Math.random() * 0.3), pan })

    if (voices.includes('pad')) {
      // Each finger moves to the nearest note of the new chord, without straying far from the middle.
      this.#hand = chord.map((n, i) => n + 12 * Math.round((this.#hand[i] * 0.6 + HOME[i] * 0.4 - n) / 12))
      this.#hand.forEach((n, i) => add('pad', n, 0, 4, i ? 0.8 : 1, (i / 3 - 0.5) * 1.2))
    }
    if (voices.includes('bass')) {
      const low = at(deg) - (at(deg) > 50 ? 12 : 0)
      for (const [t, s, len] of this.#bass) if (!t || Math.random() < 0.85) add('bass', low + at(deg + s) - at(deg), t, len, t ? 0.7 : 1)
      if (k === 7) add('bass', low + at(deg + 1) - at(deg), 3.5, 0.5, 0.6)
    }
    if (voices.includes('pluck')) {
      const fill = 0.35 + 0.5 * heat
      this.#figure.forEach((s, i) => {
        if (Math.random() > (i % 2 ? fill : fill + 0.25) || (k === 7 && i > 3)) return
        const n = chord[s % 4] + 12 * (1 + Math.floor(s / 4))
        add('pluck', n > 84 ? n - 12 : n, i / 2, 0.9, i % 4 ? 0.65 : 0.9, i % 2 ? 0.45 : -0.45)
      })
    }
    if (voices.includes('lead')) {
      // Said, answered a little differently, said again, and left to ring.
      const half = k % 2
      if (k < 6)
        for (const n of this.#tune) {
          const t = n.at - half * 4
          if (t < 0 || t >= 4) continue
          let s = n.step + (k > 1 && k < 4 && half ? 1 : k > 3 && half ? -2 : 0)
          // Long and strong beats belong to the chord.
          if (t % 2 === 0) while (![0, 2, 4].includes((((s - deg) % 7) + 7) % 7)) s--
          add('lead', at(s) + 12, t, 1.4, 0.9, 0.12)
        }
      else if (k === 6) add('lead', at(deg + 4) + 12, 0, 5, 0.75, 0.12)
    }
    if (voices.includes('kick')) for (const t of heat > 0.6 ? [0, 1.5, 2] : [0, 2]) add('kick', 36, t, 0.3, t % 2 ? 0.5 : 0.9)
    if (voices.includes('tick'))
      for (let i = 1; i < 8; i++) if (i % 4 === 2 || (Math.random() < heat * 0.6 && k !== 6)) add('tick', 84, i / 2, 0.1, i % 4 === 2 ? 0.9 : 0.45, i % 2 ? 0.5 : -0.3)
    return { tones, chord, shift: this.#shift }
  }
}

/** A bell: how many times its pitch, and how loud. */
const BELL = [[1, 1], [2.01, 0.28], [3.02, 0.1]]
/** The shape of a tune that answers the player, as steps up the chord. */
const TURNS = [0, 1, 2, 1, 3, 2, 4, 2, 1, 2, 3, 1, 2, 0, 1, 0]

/** @type {typeof import('./music.d.ts').Music} */
export const Music = class {
  heat = 0.4
  /** @type {AudioNode | undefined} */
  out
  #mood
  #composer
  /** @type {BaseAudioContext | undefined} */
  #context
  #loud = () => 0
  /** What was written last. @type {{ at: number, bar: Bar }[]} */
  #bars = []
  #next = 0
  #step = 0
  /** When each pitch was last heard. @type {Map<number, number>} */
  #last = new Map()

  /** @param {Mood} mood */
  constructor(mood) {
    this.#mood = mood
    this.#composer = new Composer(mood)
  }

  /** @param {Mood} mood */
  play(mood) {
    if (mood === this.#mood) return
    this.#mood = mood
    this.#composer = new Composer(mood)
    this.heat = 0.4
  }

  /** @param {BaseAudioContext} context @param {import('./music.d.ts').Band} band */
  begin(context, { out, perform, loud }) {
    this.#context = context
    this.#loud = loud
    this.out = out
    /** Keeps a little more written than has been heard. */
    const write = () => {
      if (context.state !== 'running') return
      if (this.#next < context.currentTime) this.#next = context.currentTime + 0.15
      // Out of sight, browsers may let this run only once a second.
      while (this.#next < context.currentTime + (document.hidden ? 2.5 : 0.6)) {
        const bar = this.#composer.next(this.heat), beat = 60 / this.#mood.bpm
        this.#bars = [...this.#bars.slice(-2), { at: this.#next, bar }]
        perform(bar, this.#next, beat)
        this.#next += 4 * beat
      }
    }
    setInterval(write, 100)
    // The next chance may be a second away.
    document.addEventListener('visibilitychange', write)
  }

  get now() { return this.#loud() > 0 && this.#context?.state === 'running' ? this.#context.currentTime : null }

  /** @param {number} degree @param {import('./music.d.ts').Note} [note] */
  note(degree, note) {
    const { root, scale } = this.#mood, n = scale.length, d = Math.round(degree)
    this.#bell(root + (this.#bars.at(-1)?.bar.shift ?? 0) + 12 + 12 * Math.floor(d / n) + scale[((d % n) + n) % n], note)
  }
  /** @param {boolean} mine @param {number} [lift] @param {import('./music.d.ts').Note} [note] */
  reply(mine, lift = 0, note) {
    const now = this.#context?.currentTime ?? 0, chord = this.#bars.findLast((b) => b.at <= now)?.bar.chord
    if (!chord) return this.note(mine ? 0 : 3, note)
    const i = TURNS[this.#step++ % TURNS.length] + lift
    this.#bell(chord[i % 3] + 12 * (1 + Math.floor(i / 3)) + (mine ? 0 : 12), note)
  }
  chime(from = 5, n = 4, vol = 0.5) {
    for (let i = 0; i < n; i++) this.note(from + i * 2, { vol: vol * (1 - i * 0.1), dur: 2.4, delay: i * 0.09 })
  }
  /** @param {number} midi @param {import('./music.d.ts').Note} [note] */
  #bell(midi, { vol = 0.5, dur = 1.6, type = 'sine', pan = 0, delay = 0 } = {}) {
    const { now, out } = this
    // The same pitch twice at once would only be noise.
    if (now === null || !out || vol <= 0 || (!delay && now - (this.#last.get(midi) ?? -1) < 0.045)) return
    this.#last.set(midi, now)
    while (midi > 100) midi -= 12
    const at = now + delay, body = gain(place(out, pan))
    swell(body.gain, vol * this.#loud() * 0.35, 0.008, at, at + dur)
    for (const [times, amp] of BELL) wave(gain(body, amp), type, hz(midi) * times, at, at + dur)
  }
  thud(vol = 0.5) {
    const { now, out } = this
    if (now === null || !out) return
    const body = gain(out)
    body.gain.setValueAtTime(vol * 0.8 * this.#loud(), now)
    body.gain.exponentialRampToValueAtTime(0.001, now + 0.5)
    const { frequency } = wave(body, 'sine', 110, now, now + 0.5)
    frequency.setValueAtTime(110, now)
    frequency.exponentialRampToValueAtTime(38, now + 0.25)
  }
}

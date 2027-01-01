/** What the music is made of, for a game or for a part of one. */
export interface Mood {
  /** The key that it begins in, as a MIDI note. */
  root: number
  /** The seven steps of its scale, in semitones from the root. */
  mode: number[]
  /** Beats a minute, four to a bar. */
  bpm: number
  /** The sections that it may have. It begins with the first. Give at least two. */
  parts: Part[]
  /** Runs of four chords, as steps of `mode`, each held for one bar. Give at least three. */
  turns: number[][]
  /** What bells are tuned to, in semitones from the root. */
  scale: number[]
}

/** Which instruments play together, from `rest`, with only two, to `full`. */
export type Part = 'rest' | 'open' | 'walk' | 'song' | 'bare' | 'full'

/** `at` and `len` are in beats, from the start of the bar. `vel` is how hard it is played, up to about 1, and `pan` goes from -1, left, to 1, right. */
export interface Tone {
  voice: 'pad' | 'bass' | 'pluck' | 'lead' | 'kick' | 'tick'
  midi: number
  at: number
  len: number
  vel: number
  pan: number
}

/** `chord`: its notes, from the bottom. `shift`: how far the key is from where the music began. */
export interface Bar { tones: Tone[]; chord: number[]; shift: number }

/**
 * Writes music, a bar at a time and never the same way twice.
 *
 * A piece is a chain of eight-bar sections. Each one picks two runs of chords, a set of instruments and a short tune,
 * states the tune, answers it, varies it and lets it rest.
 */
export class Composer {
  constructor(mood: Mood)
  /** `heat`, from 0 to 1, is how lively the game is. It chooses fuller sections, and adds notes to the one being played. */
  next(heat: number): Bar
}

export interface Band {
  /** Where bells and thuds go. */
  out: AudioNode
  /** Plays a bar on the game's own instruments. `at` is when it starts, and `beat` how long a beat is, in seconds. */
  perform(bar: Bar, at: number, beat: number): void
  /** How loud new bells and thuds are, from 0 to 1. At 0 none start. */
  loud: () => number
}

/** `dur` and `delay` are in seconds, and `pan` goes from -1, left, to 1, right. */
export interface Note { vol?: number; dur?: number; type?: OscillatorType; pan?: number; delay?: number }

/** Music that is written as it plays, and bells for what happens in the game, in tune with it. */
export class Music {
  constructor(mood: Mood)
  /** How lively the game is, from 0 to 1. The music follows. */
  heat: number
  /** Where bells and thuds go, as given to `begin`. */
  out?: AudioNode
  /** What time it is for the sound, or null if nothing new would be heard. */
  readonly now: number | null
  /** Starts the music, and lets bells be heard. Call it once. */
  begin(context: BaseAudioContext, band: Band): void
  /** Changes to other music, from the next bar. */
  play(mood: Mood): void
  /** A bell on the mood's scale. Any integer `degree` works, and higher is higher. */
  note(degree: number, note?: Note): void
  /** The next note of a tune that follows the music's chords, so that a rally plays a melody. `lift` moves it up, and a note that isn't `mine` is higher. */
  reply(mine: boolean, lift?: number, note?: Note): void
  /** `n` rising bells for something good. */
  chime(from?: number, n?: number, vol?: number): void
  /** A soft low thud. */
  thud(vol?: number): void
}

/** The frequency of a MIDI note. */
export function hz(midi: number): number
/** Each of these makes a part of an instrument, which leads `to` the next. */
export function gain(to: AudioNode, level?: number): GainNode
/** Somewhere from left, -1, to right, 1. */
export function place(to: AudioNode, pan: number): StereoPannerNode
export function wave(to: AudioNode, shape: OscillatorType | PeriodicWave, frequency: number, at: number, end: number, detune?: number): OscillatorNode
/** Plays `dur` seconds of a buffer, from `skip` seconds into it. */
export function noise(to: AudioNode, buffer: AudioBuffer, at: number, dur: number, skip?: number): void
/** Rises to `peak` within `attack` seconds, then falls away so that it is gone by `end`. */
export function swell(level: AudioParam, peak: number, attack: number, at: number, end: number): void
/** Noise that dies away over 3.2 seconds, or the first `seconds` of it. */
export function hiss(context: BaseAudioContext, seconds: number, loud?: number): AudioBuffer
/** What goes into it comes out as an echo, shaped by `buffer`. */
export function echo(to: AudioNode, buffer: AudioBuffer, loud: number): GainNode

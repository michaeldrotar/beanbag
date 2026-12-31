/** Light as red, green and blue. It adds up as real light does, and blooms harder above 1. */
export type RGB = readonly [number, number, number]

/** A part of the page, in CSS pixels. */
export interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

/** Numbers for a shader to look up, `w` across and `h` down, four to a place. Values between places are smoothed. */
export interface Table {
  w: number
  h: number
  data: Float32Array
}

/** What makes the picture the game's own. */
export interface Style {
  /** GLSL with `vec3 finish(vec3 light)`, which turns the light of a pixel into its colour on the screen. It can use `uv`, from 0 to 1, and `time`, in seconds. */
  finish: string
  /** GLSL functions that the game's own shaders share. */
  helpers?: string
  /** The font of `text`, as in CSS, such as `system-ui, sans-serif`. */
  font: string
}

/**
 * Draws glowing shapes, shaders and words. Light may be brighter than the screen can show, and what is brightest blooms.
 *
 * Shapes are placed in world units, which are whatever the camera says. y points down. For all shapes, `a` is how strong
 * they are, `glow` how far their halo reaches, `strength` how bright it is, and `hides` how much they cover what is
 * behind them: 0 is pure light.
 */
export class Glow {
  /** `over` lies on top of `canvas` for the words, and is moved and sized to fit them. It throws without WebGL 2. */
  constructor(canvas: HTMLCanvasElement, over: HTMLCanvasElement, style: Style)
  /** For drawing that needs more than shapes and `shade`. Call `open` before drawing to the picture with it. */
  readonly gl: WebGL2RenderingContext
  /** Seconds, as given to `begin`. */
  t: number
  /** The canvas's size in CSS pixels. */
  readonly w: number
  readonly h: number
  /** The part of the canvas that `fit` may use, because no panel covers it. */
  free: Rect
  /** Where the camera is, and how many CSS pixels a unit takes. Move it with `fit` or `look`. */
  readonly cam: { x: number; y: number; s: number }
  /** The place on the canvas where the camera's position is seen. */
  readonly mid: { x: number; y: number }
  /** From 1, the whole picture, to 0, only `fadeTo`. */
  fade: number
  fadeTo: RGB
  /** How strong the bloom is. */
  bloom: number
  /** How much darker the corners are, from 0 to 1. */
  vignette: number
  /** Multiplies how strong everything but shaders is. `begin` sets it back to 1. */
  alpha: number
  /** Below 1, the picture has fewer pixels, for slow computers. */
  quality: number

  /** Fits the picture to the canvas's size on the page. Call it before `begin`. */
  resize(): void
  begin(t: number): void
  /** Shows what was drawn since `begin`. */
  end(): void

  /** Moves the camera to a box in the world, so that all of it fits into `free`. */
  fit(halfW: number, halfH: number, x?: number, y?: number, margin?: number): void
  look(x: number, y: number, s: number, midX?: number, midY?: number): void
  toWorld(x: number, y: number): { x: number; y: number }
  toScreen(x: number, y: number): { x: number; y: number }

  disc(x: number, y: number, r: number, c: RGB, a?: number, glow?: number, strength?: number, hides?: number): void
  /** With round ends. `r` is half its width. */
  line(x0: number, y0: number, x1: number, y1: number, r: number, c: RGB, a?: number, glow?: number, strength?: number, hides?: number): void
  /** A line with square ends, for chains that must join without beads. */
  strip(x0: number, y0: number, x1: number, y1: number, r: number, c: RGB, a?: number, glow?: number, strength?: number, hides?: number): void
  /** `th` is half its thickness. */
  ring(x: number, y: number, r: number, th: number, c: RGB, a?: number, glow?: number, strength?: number, hides?: number): void
  /** Part of a ring, from the angle `from` through `span`, with round ends. */
  arc(x: number, y: number, r: number, th: number, from: number, span: number, c: RGB, a?: number, glow?: number, strength?: number, hides?: number): void
  /** With equal sides, and corners `r` from the middle. `th` draws only its outline. */
  poly(x: number, y: number, r: number, sides: number, turn: number, c: RGB, a?: number, th?: number, glow?: number, strength?: number, hides?: number): void
  /** What two discs have in common. `th` draws only its outline. */
  lens(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number, c: RGB, a?: number, th?: number, glow?: number, strength?: number, hides?: number): void
  /** Words above everything else. `size` is in CSS pixels. If it moves, give a `font` size that stays, because every new one takes the browser long to set up. */
  text(s: string, x: number, y: number, size: number, c: RGB, a?: number, align?: CanvasTextAlign, weight?: number, font?: number): void

  /**
   * Draws a shader over the whole picture. `body` is GLSL with `void main()`, which writes its light to `o`, and to `o.a`
   * how much it hides. It can use `uv`, `world()`, `hash`, `noise`, `fbm`, the seconds `uT` and up to 16 `params` as `uP`.
   *
   * Each of `soft`, two at most, is another such body for what has no fine detail, such as clouds. It is worked out for
   * few points, and `body` reads it smoothed, as `soft(0)`. Or it is a table, which `look(0, place)` reads.
   */
  shade(body: string, params?: readonly (readonly number[])[], soft?: readonly (string | Table)[]): void
  /** Draws the shapes so far, before the game uses `gl` itself. */
  flush(): void
  /** Makes `gl` draw to the picture. Prepare other textures before, because leaving a picture half done is slow on phones. */
  open(): void
}

export interface Particle { x: number; y: number; vx: number; vy: number; r: number; c: RGB; t: number; life: number; drag: number }

/** Bursts of light that drift and fade. */
export class Particles {
  constructor(max?: number)
  list: Particle[]
  add(x: number, y: number, vx: number, vy: number, r: number, c: RGB, life?: number, drag?: number): void
  burst(x: number, y: number, n: number, speed: number, r: number, c: RGB, life?: number, from?: number, span?: number): void
  update(dt: number): void
  draw(glow: Glow): void
}

/** A trail of the last positions, equally long however many frames a second are drawn. It keeps `most` points, 60 a second. */
export class Trail {
  constructor(most?: number)
  pts: { x: number; y: number }[]
  push(x: number, y: number, dt: number): void
  draw(glow: Glow, r: number, c: RGB, a?: number): void
}

export const TAU: number
/** Keeps a number from `low` to `high`, which are 0 and 1 by default. */
export function clamp(v: number, low?: number, high?: number): number
/** From 0 to 1 with a soft start and a soft stop. */
export function ease(k: number): number
/** Brings a number closer to another, equally fast at every frame rate: `v = near(v, target, 6, dt)`. */
export function near(v: number, to: number, speed: number, dt: number): number
export function mix(a: RGB, b: RGB, k: number): RGB
export function scale(c: RGB, k: number): RGB
/** The colour for CSS. */
export function rgbCss(c: RGB, alpha?: number): string

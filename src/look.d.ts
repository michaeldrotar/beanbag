import type { BUTTON } from './pad.d.ts'

/** The other parts of a controller that have a look. The numbers of the sticks are those of pressing them, and the d-pad has that of its first button. */
export const PART: { readonly leftStick: 10, readonly rightStick: 11, readonly dpad: 12 }

/** What is on a button. */
export interface Sign {
  /** In plain words, such as `A`, `Cross`, `L1` or `Left stick`. */
  readonly name: string
  /**
   * The same as HTML with a label for screen readers, for the game to style. It is an SVG of the class `glyph`, or a `span` of `glyph word` for what is only written.
   * Inside are `key` for the button itself, `bold` for a plus or minus, `rim` and `small` for a stick, `cross` for the d-pad, and `on` and `off` where it shows a place.
   */
  readonly picture: string
}

/** By a number in `BUTTON` or `PART`. */
export type Look = Readonly<Record<(typeof BUTTON)[keyof typeof BUTTON] | (typeof PART)[keyof typeof PART], Sign>>

/**
 * What is on every button of the controller with this `id`. Where nobody knows, it is where the button is, such as `Bottom`.
 * So it is for a single Joy-Con, which is held on its side.
 */
export function lookOf(id: string): Look

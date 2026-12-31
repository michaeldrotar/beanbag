export type Way = 'up' | 'down' | 'left' | 'right'

/** The buttons of the standard layout, by where they are. `menu` is Start, and opens pause or settings in every game. */
export const BUTTON: {
  readonly bottom: 0, readonly right: 1, readonly left: 2, readonly top: 3
  readonly leftShoulder: 4, readonly rightShoulder: 5, readonly leftTrigger: 6, readonly rightTrigger: 7
  readonly view: 8, readonly menu: 9
}

/**
 * Which button confirms in a menu and which goes back, on the controller with this `id`. Nintendo confirms with the one on the right,
 * also on a single Joy-Con that is held on its side. All others confirm with the one at the bottom.
 */
export function buttonsOf(id: string): { readonly confirm: 0 | 1, readonly back: 0 | 1 }

/** A controller, as it was when it was last read. It is the same object each time, so copy what has to be kept. */
export interface Pad {
  /** What the browser tells about it, such as its `id` and its other stick. */
  readonly gamepad: Gamepad
  /** Which buttons are held. */
  readonly down: readonly boolean[]
  /** Which buttons went down since the last read. */
  readonly pressed: readonly boolean[]
  /** The left stick, from -1 to 1, as the browser tells it. At rest it is never quite 0. */
  readonly x: number
  readonly y: number
  /** Where the d-pad or the left stick points. */
  readonly way: Way | null
  /** The same, but only when a menu should move: at once, and again and again while it is held. */
  readonly moved: Way | null
  /** `moved` comes from holding on. */
  readonly repeats: boolean
  /** The player has just pressed a button or pushed the stick. */
  readonly acts: boolean
  /** It has just appeared. Browsers show a controller at its first press, which may be meant to do no more than that. */
  readonly first: boolean
}

export interface Pads {
  /** Call it once in every frame. It returns the controller that was used last, or null if there is none. It also reads while another window has the focus. */
  read(now: number): Pad | null
  /** Some controller is there, so a game has to go on reading. Browsers don't tell when a button is pressed. */
  readonly connected: boolean
  /** A direction that is held now moves nothing more until it changes. Call it when a menu opens. */
  settle(): void
}

export interface Choices {
  /** How far a trigger has to go to count as held, from 0 to 1. Without it, that is up to the browser, which takes a light touch. */
  trigger?: number
  /** Leave out controllers whose buttons may not be where they should be. */
  standard?: boolean
}

export function openPads(choices?: Choices): Pads

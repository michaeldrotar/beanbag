export interface Loop {
  /** Asks for a frame now. It starts the loop, and ends a rest early. */
  wake(): void
}

export interface Rate {
  /** The player wants every frame that the screen has, or this moment of the game needs them. */
  full?: () => boolean
  /** The player wants fewer frames drawn while they use another window. */
  limit?: () => boolean
}

/**
 * Runs `frame` for as many of the screen's frames as are worth it: about 60 a second, or all of them with `full`.
 *
 * `frame` gets the time in milliseconds, and whether to draw. That is false only while `limit` keeps the picture at
 * 30 a second. Until then a game may still step, or leave it for the next frame that draws.
 *
 * It returns how many milliseconds the picture can stay as it is: nothing or 0 to go on with the next frame,
 * and Infinity to rest until `wake`.
 */
export function openLoop(frame: (now: number, draws: boolean) => number | void, rate?: Rate): Loop

export interface Sound {
  /** What all of the game's sound passes on its way out, last of all. Connect it to the context's destination. */
  readonly out: GainNode
  /** Whether the game may be heard now. If not, no sound needs to start. */
  readonly open: boolean
  /** The game may be heard, but the browser is still waiting for a click or a key. */
  readonly blocked: boolean
  /** Checks again whether the game may be heard. Call it after every change of a mute, a volume or the setting. */
  follow(): void
  /** Keeps the engine going for this many seconds though the game may not be heard, for a call that goes around `out`. */
  stay(seconds: number): Promise<void>
}

export interface Rules {
  /** There is something to hear: not muted, and not all volumes at 0. */
  audible?: () => boolean
  /** The player wants to hear the game while they use another window or tab. */
  background?: () => boolean
  /**
   * How many seconds of silence pass before the engine rests, for a player who is `away` or who muted the game.
   * What was heard then goes on where it was. Give it as long as the longest echo to come back without the rest of it.
   */
  linger?: (away: boolean) => number
}

/**
 * Decides when a game may be heard, and rests the sound engine when it may not.
 * It goes silent at once, without a click, and comes back with a quick fade.
 */
export function openSound(context: AudioContext, rules?: Rules): Sound

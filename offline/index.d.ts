/** What a game keeps to play without internet. */
export interface Offline {
  /**
   * The built HTML file for each address that works offline, such as `{ '/play': 'play/index.html' }`. An address that
   * ends in `/*` stands for every one under it. Offline, `/` goes on to the first without a `*`, unless it's here itself.
   */
  pages: Record<string, string>
  /** Other built files that the game needs, such as `media/court.jpg`, when its code puts their names together and doesn't have them whole. */
  also?: string[]
  /** Publishes the switch-off: a browser that has a copy clears it the next time it opens the site, and none makes a new one. */
  off?: boolean
}

/**
 * A Vite plugin that makes a built game open, reload and play without internet, in a browser that opened one of its
 * `pages` online before. A game that is built in several steps adds it to the last one.
 */
export function offline(options: Offline): {
  name: string
  apply: 'build'
  configResolved(config: { root: string, build: { outDir: string } }): void
  writeBundle: { order: 'post', sequential: true, handler(): void }
}

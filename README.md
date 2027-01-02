# Stubworks

<img src="icon.svg" alt="" width="96">

Stubworks is what every [Stay Put Game](https://www.stayputgames.com) sits on. It makes a browser game run smoothly, stay light on battery, and feel right on any screen, with any controls.

It handles how a game runs, not how it looks or plays. Each game keeps its own rules, art, music and menus.

## What belongs here

Code goes in if it checks that games keep Stubworks's promises, or if all three of these are true:

1. It runs inside a game while someone plays.
2. At least two games use it today.
3. It would still make sense in a game nobody has thought of yet.

Accounts, the header, visit counts, holidays and the studio intro belong to [stay-put-games](https://github.com/michaeldrotar/stay-put-games).

## Run a game

Each part is an import of its own, so that a game only bundles what it uses. All of them come with types.

### Frame loop

`openLoop` decides when a game steps and draws: about 60 times a second, or on every frame that the screen has. It can keep the picture at 30 a second while the player uses another window, and rest while nothing changes. A hidden page gets no frames.

```js
import { openLoop } from 'stubworks/loop'

const loop = openLoop((now, draws) => {
  step(now)
  if (draws) draw()
  return paused ? Infinity : 0 // how many milliseconds the picture can stay as it is
}, { full: () => settings.fullFrameRate, limit: () => settings.limitInBackground })

loop.wake() // to start, and whenever something changes during a rest
```

### Sound rules

`openSound` decides when a game may be heard, and rests the sound engine when it may not: when the player uses another window or tab, unless they want sound in the background, and when there is nothing to hear. Silence comes at once, and sound returns with a quick fade. The game makes the sounds, and may give the context any sample rate.

```js
import { openSound } from 'stubworks/sound'

const context = new AudioContext()
const sound = openSound(context, {
  audible: () => !settings.muted && settings.volume > 0,
  background: () => settings.soundInBackground,
})
mixer.connect(sound.out).connect(context.destination)

settings.muted = true
sound.follow() // after every change of a mute, a volume or the setting
```

### Music

`Music` writes music while it plays, never the same way twice, and bells for what happens in the game, in tune with it. The game says what the music is made of, and plays it on instruments of its own.

```js
import { Music, gain, hz, swell, wave } from 'stubworks/music'

const calm = {
  root: 48, bpm: 96, mode: [0, 2, 4, 5, 7, 9, 11], scale: [0, 2, 4, 7, 9], // `scale` is for the bells
  parts: ['open', 'walk', 'song'], // from `rest`, with two instruments, to `full`
  turns: [[3, 0, 4, 5], [0, 4, 1, 3], [5, 4, 3, 4]], // four chords each
}
const music = new Music(calm)
music.begin(context, {
  out: bells, // where bells go
  loud: () => settings.volume, // how loud new ones are
  perform({ tones }, at, beat) { // the next bar, which starts at `at`
    for (const tone of tones) {
      const start = at + tone.at * beat, end = start + tone.len * beat, body = gain(tunes)
      swell(body.gain, 0.1 * tone.vel, 0.01, start, end)
      wave(body, 'triangle', hz(tone.midi), start, end)
    }
  },
})

music.heat = 0.8 // how lively the game is: fuller music, with more notes
music.reply(true) // the next note of a tune that follows the chords
music.note(5) // a bell on the scale
music.play(tense) // from the next bar
```

There are also `chime` and `thud`. `place`, `noise`, `hiss` and `echo` also help to build instruments. The [types](src/music.d.ts) explain each.

### Controllers

`openPads` reads controllers: which one was used last, what is held, what was just pressed, and where a menu should move. How a stick feels in play is up to the game.

```js
import { BUTTON, buttonsOf, openPads } from 'stubworks/pad'

const pads = openPads()

// in every frame
const pad = pads.read(now)
if (pad?.pressed[BUTTON.menu]) openMenu()
if (pad?.moved) moveFocus(pad.moved) // 'up', 'down', 'left' or 'right'
if (pad) {
  const { confirm, back } = buttonsOf(pad.gamepad.id)
  if (pad.pressed[confirm]) choose()
  if (pad.pressed[back]) goBack()
}
```

`buttonsOf` follows each controller's own convention. Nintendo confirms with the button on the right and goes back with the one at the bottom, also on a single Joy-Con that is held on its side. Every other controller has it the other way round. It is for menus: in play, a button does the same on every controller.

### Button pictures

`lookOf` tells what is on each button of a controller, as a `name` for text and as a `picture`. Where nobody knows what is on it, both say where the button is.

```js
import { BUTTON, buttonsOf } from 'stubworks/pad'
import { PART, lookOf } from 'stubworks/look'

const look = lookOf(pad.gamepad.id)
hint.innerHTML = `${look[buttonsOf(pad.gamepad.id).confirm].picture} Play`
look[BUTTON.leftShoulder].name // 'LB', 'L1' or 'L'
look[PART.leftStick].picture // also `rightStick` and `dpad`
```

The game styles the pictures. Each has the class `glyph`, and the [types](src/look.d.ts) list the classes inside.

### Shared keys

`sharedKey` tells the keys that mean the same in every game: M mutes or unmutes, and Esc opens pause or settings.

```js
import { sharedKey } from 'stubworks/keys'

addEventListener('keydown', (event) => {
  const key = sharedKey(event)
  if (key === 'mute') toggleMute()
  if (key === 'menu') openMenu()
})
```

### Glowing pictures

`Glow` draws shapes of light, shaders and words with WebGL 2. Light may be brighter than the screen can show, and what is brightest blooms. The game says how light turns into colours, so that its pictures keep a look of their own.

```js
import { Glow, Particles } from 'stubworks/glow'

const glow = new Glow(canvas, over, { // `over` is a second canvas on top, for the words
  finish: 'vec3 finish(vec3 light) { return pow(light / (1. + light), vec3(1. / 2.2)); }',
  font: 'system-ui, sans-serif',
})
const sparks = new Particles()

// in every frame
glow.resize()
glow.begin(seconds)
glow.fit(1, 0.6) // the camera shows a box this far to each side of the middle
glow.disc(ball.x, ball.y, 0.02, [1, 0.8, 0.5], 1, 0.1) // 0.1 is how far its halo reaches
sparks.draw(glow)
glow.text('3 : 2', 0, -0.5, 24, [1, 1, 1])
glow.end()
```

There are also lines, rings, arcs, polygons and lenses, and `shade` draws a shader over the whole picture, with clouds and the like at a lower cost. `Trail` follows something that moves, and `clamp`, `ease`, `near`, `mix` and `scale` help with movement and colours. The [types](src/glow.d.ts) explain each.

It only holds the memory that the picture needs: the layer of words is as large as the words, and a hidden page has nothing to draw with.

## Play without internet

`offline` makes a built game open, reload and play without internet, in a browser that opened it online before. It's a Vite plugin, and a game adds nothing else:

```js
import { offline } from 'stubworks/offline'

export default defineConfig({
  plugins: [offline({ pages: { '/play': 'play/index.html' } })],
})
```

`pages` has the built HTML file for each address that works offline. `'/play/*'` stands for every address under `/play`, also for those with a file of their own. Offline, `/` opens the first address without a `*`, unless it's in the list itself. A game that is built in several steps adds the plugin to the last one.

- **What is kept:** the pages, and every script, style, font, picture and sound whose whole name is in them or in what they load. That includes what only loads later, when it's first needed. A name that the code puts together, as in `media/${name}.jpg`, can't be found, so list those files in `also: ['media/court.jpg']`. The build says how many files that is and how large, and the built `offline.js` lists them. Nothing else is ever kept, such as accounts, visit counts, other sites and the homepage. Only the addresses in `pages` start a copy.
- **The first visit:** the copy is made once the page has loaded, one file at a time, and asks the site only for what the browser doesn't have yet.
- **Links out of the game:** offline, a link to the homepage opens the game again, and other pages say that they need a connection and open once there is one. To find out first, ask for the page with `fetch('/', { method: 'HEAD', cache: 'no-store' })`. The copy never answers that, and `navigator.onLine` is also true on Wi-Fi without internet.
- **Updates:** the network always goes first, and the copy only steps in when it fails. So everyone online gets a new version as soon as it's published. The copy follows in the background, and is only replaced by a whole version. A game that is open plays on with the files that it started with. That needs a hash in the name of everything that changes with the code, which Vite gives to whatever isn't in `public`.
- **Saves:** they stay as they are. Someone who loses the connection right after an update can still get the version before, so a game must not harm a save from a newer one.
- **When it can't:** a browser without service workers, or that refuses to store the copy, plays online.

In development and on plain `localhost` nothing is kept, so tests and measurements see the game as it is. To try it, open a built game at `http://game.localhost:4173/play`, then stop the server.

To switch it off for everyone, add `off: true` and publish. A browser then clears its copy the next time it opens any page of the site. Removing the plugin instead leaves old copies in place, and so does going back to a version from before it.

## Measure a game

`npm run perf` measures how hard a game works the computer, and compares versions of it. It builds them from GitHub, opens the same scenes in each, and takes turns between them. It needs Node 22 and the installed Chrome.

```sh
npm install
npm run perf -- parallax                         # what is on main now
npm run perf -- parallax 93e3e0e main            # two or more versions, by commit, branch or address
npm run perf -- parallax --scene "The Reactor"   # only this scene
npm run perf -- parallax --runs 5                # instead of 3
npm run perf -- parallax --profile               # also what takes the most time and holds the most memory
npm run perf -- parallax http://localhost:5173 --scenes ../parallax/perf/scenes.js   # work that isn't on GitHub yet
```

A line ends in LOOK when a measure is worse by more than a tenth in every run, and by enough to notice. To find the cause:

1. Run it again with only that scene and `--runs 5`, while nothing else is busy.
2. Try commits between the two versions until one makes the difference.
3. Add `--profile` for that commit and the one before it. If the functions look the same, the graphics card or the sound is doing the work: compare `draws in a frame`, and try the scene muted. For memory, compare the lists of the largest things.

`without focus` is the frame rate while another window is in use. It stays the same as `frames a second`, unless the game pauses then.

`draws in a frame` and `instructions, M a frame`, in millions, barely change between runs. The processor and watts depend on what else the computer is doing and on how fast its chip runs at the time, so compare them only within one report. Instructions and watts need a Mac with an Apple chip.

### Memory

`memory, MB` is what the game itself holds, without the browser around it. It's made up of:

- `graphics memory`: WebGL textures, render targets and geometry
- `canvas memory`: canvases, with what WebGL keeps beside them to sort by depth and smooth edges
- `sound memory`: sounds that are ready to play
- `JavaScript memory`: code, objects and raw data such as typed arrays

It leaves out pictures and videos in the page, WebGPU, workers, and the copies that the browser makes, such as the few it keeps of a canvas that changes.

For a game that is already running, this tells what holds the memory in each scene, or in one of them:

```sh
node perf/memory.js http://localhost:5173 ../parallax/perf/scenes.js "The Reactor"
```

### A game's scenes

Each game has a `perf/scenes.js` with the few moments people spend the most time in and the busiest one. A scene opens `path`, and `enter` returns when it's ready to measure. It gets a Playwright `page`, and should show the same thing every time, with a fixed seed, save and clock where the game allows it.

```js
export default {
  'Crowded battle': { path: '/play', enter: async (page) => { /* … */ } },
}
```

[stay-put-games](https://github.com/michaeldrotar/stay-put-games#performance) measures every game that changed each night.

## Copyright

© 2026 Michael Drotar. All rights reserved. You're welcome to read the code, but not to copy or reuse it.

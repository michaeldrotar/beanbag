import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { after, before, beforeEach, test } from 'node:test'
import { chromium } from 'playwright'
import { near, Particles, rgbCss, Trail } from '../src/glow.js'

const PAGE = `<!doctype html><style>body{margin:0}canvas{position:fixed;left:0;top:0;width:400px;height:300px}</style><canvas id="view"></canvas><canvas id="over"></canvas>
<script type="module">
import { Glow } from '/glow.js'
const view = document.getElementById('view'), over = document.getElementById('over')
const glow = window.glow = new Glow(view, over, { finish: 'vec3 finish(vec3 light){ return light; }', helpers: 'float half_(){ return .5; }', font: 'sans-serif' })
glow.bloom = glow.vignette = 0
/** Draws one frame, and reads its colours at these places, in CSS pixels. */
window.frame = (draw, ...places) => {
  glow.resize()
  glow.begin(1)
  glow.look(0, 0, 1, 0, 0)
  draw(glow)
  glow.end()
  const { gl } = glow, ratio = view.width / 400
  return places.map(([x, y]) => {
    const pixel = new Uint8Array(4)
    gl.readPixels(x * ratio, (300 - y) * ratio, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
    return [...pixel.slice(0, 3)]
  })
}
</script>`

let browser, server, page
before(async () => {
  browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] })
  server = createServer((request, response) => {
    const code = request.url === '/glow.js'
    response.setHeader('Content-Type', code ? 'text/javascript' : 'text/html').end(code ? readFileSync(new URL('../src/glow.js', import.meta.url)) : PAGE)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  page = await browser.newPage({ viewport: { width: 400, height: 300 }, deviceScaleFactor: 2 })
})
beforeEach(async () => {
  await page.goto(`http://127.0.0.1:${server.address().port}`)
  await page.waitForFunction(() => window.glow)
})
after(async () => {
  await browser?.close()
  server?.close()
})

const RED = [255, 0, 0], BLACK = [0, 0, 0]

test('each shape is where it was put, and nowhere else', async () => {
  const seen = await page.evaluate(() => {
    const red = [1, 0, 0]
    return {
      disc: frame((g) => g.disc(100, 100, 20, red), [100, 100], [115, 100], [125, 100]),
      line: frame((g) => g.line(50, 50, 150, 50, 5, red), [50, 50], [153, 50], [100, 58]),
      strip: frame((g) => g.strip(50, 50, 150, 50, 5, red), [100, 50], [153, 50]),
      ring: frame((g) => g.ring(200, 150, 50, 4, red), [250, 150], [200, 100], [200, 150]),
      'large ring': frame((g) => { g.look(0, 0, 4, 0, 0); g.ring(50, 37, 30, 1, red) }, [320, 148], [80, 148], [200, 268], [200, 148]),
      arc: frame((g) => g.arc(200, 150, 50, 4, 0, -Math.PI / 2, red), [250, 150], [200, 100], [150, 150]),
      poly: frame((g) => g.poly(200, 150, 50, 4, 0, red), [240, 150], [235, 185]),
      lens: frame((g) => g.lens(180, 150, 40, 220, 150, 40, red), [200, 150], [165, 150], [235, 150]),
    }
  })
  assert.deepEqual(seen, {
    disc: [RED, RED, BLACK], line: [RED, RED, BLACK], strip: [RED, BLACK], ring: [RED, RED, BLACK], 'large ring': [RED, RED, RED, BLACK],
    arc: [RED, RED, BLACK], poly: [RED, BLACK], lens: [RED, BLACK, BLACK],
  })
})

test('light adds up, and what hides covers it', async () => {
  const [added, hidden] = await page.evaluate(() => [
    frame((g) => { g.disc(100, 100, 20, [1, 0, 0]); g.disc(100, 100, 20, [0, 1, 0]) }, [100, 100]),
    frame((g) => { g.disc(100, 100, 20, [1, 0, 0]); g.disc(100, 100, 20, [0, 1, 0], 1, 0, 0, 1) }, [100, 100]),
  ])
  assert.deepEqual([added, hidden], [[[255, 255, 0]], [[0, 255, 0]]])
})

test('more shapes than there is room for at first are all drawn', async () => {
  const seen = await page.evaluate(() => frame((g) => { for (let i = 0; i < 3000; i++) g.disc(i < 1 || i > 2998 ? 50 + i / 10 : 200, 100, 5, [1, 0, 0]) }, [50, 100], [200, 100], [349, 100]))
  assert.deepEqual(seen, [RED, RED, RED])
})

test('a shader reads its numbers, what is soft behind it, and tables', async () => {
  const seen = await page.evaluate(() => {
    const table = { w: 1, h: 1, data: new Float32Array([0, 0, 1, 0]) }
    return frame((g) => g.shade('void main(){ o = vec4(uP[0].x, soft(0).g, look(1, vec2(.5)).b, 1.); }', [[1]], ['void main(){ o = vec4(0., half_() * 2., 0., 1.); }', table]), [100, 100])
  })
  assert.deepEqual(seen, [[255, 255, 255]])
})

test('the picture fades to a colour', async () => {
  assert.deepEqual(await page.evaluate(() => { glow.fade = 0; glow.fadeTo = [0, 0, 1]; return frame((g) => g.disc(100, 100, 50, [1, 0, 0]), [100, 100]) }), [[0, 0, 255]])
})

test('the camera fits a box into the free part', async () => {
  const [corner, back] = await page.evaluate(() => {
    glow.free = { left: 200, top: 0, right: 400, bottom: 300 }
    glow.fit(1, 1, 5, 5, 0)
    return [glow.toScreen(4, 5), glow.toWorld(200, 150)]
  })
  assert.deepEqual(corner, { x: 200, y: 150 })
  assert.deepEqual(back, { x: 4, y: 5 })
})

test('words have a layer that is no larger than they need, and none without them', async () => {
  const write = (...words) => page.evaluate((words) => {
    frame((g) => { for (const [x, y] of words) g.text('Ready', x, y, 20, [1, 1, 1]) })
    const over = document.getElementById('over'), { left, top, right, bottom } = over.getBoundingClientRect()
    return { size: over.width * over.height, display: over.style.display, left, top, right, bottom }
  }, words)
  const one = await write([200, 150])
  assert.ok(one.left < 170 && one.right > 230 && one.top < 140 && one.bottom > 160, 'it covers the words')
  assert.ok(one.size < 800 * 600 / 2, 'and not the whole page')
  assert.deepEqual(await write([204, 146]), one, 'it stays while words move a little')
  const two = await write([40, 20], [360, 280])
  assert.deepEqual([two.left, two.top, two.right, two.bottom], [0, 0, 400, 300])
  assert.ok((await write([200, 150])).size < two.size)
  assert.deepEqual((({ size, display }) => ({ size, display }))(await write()), { size: 0, display: 'none' })
})

test('words are drawn where they belong, also on a part of the page', async () => {
  const draw = (words) => page.evaluate((words) => { frame((g) => { for (const [x, y] of words) g.text('I', x, y, 30, [1, 1, 1], 1, 'center', 700) }) }, words)
  const light = async () => {
    const bytes = await page.screenshot({ clip: { x: 295, y: 195, width: 10, height: 10 } })
    return page.evaluate(async (url) => {
      const picture = await createImageBitmap(await (await fetch(url)).blob()), canvas = new OffscreenCanvas(20, 20), ink = canvas.getContext('2d')
      ink.drawImage(picture, 0, 0)
      return [...ink.getImageData(10, 10, 1, 1).data.slice(0, 3)]
    }, `data:image/png;base64,${bytes.toString('base64')}`)
  }
  await draw([[300, 200]])
  assert.deepEqual(await light(), [255, 255, 255])
  await draw([])
  assert.deepEqual(await light(), BLACK)
})

test('a hidden page holds nothing to draw with, and draws again when it is back', async () => {
  const [textures, seen] = await page.evaluate(() => {
    const { gl } = glow, live = new Set()
    const { createTexture, deleteTexture } = gl
    gl.createTexture = () => { const made = createTexture.call(gl); live.add(made); return made }
    gl.deleteTexture = (texture) => { live.delete(texture); deleteTexture.call(gl, texture) }
    const paint = () => frame((g) => { g.shade('void main(){ o = soft(0); }', [], ['void main(){ o = vec4(0., 0., 1., 1.); }']); g.disc(100, 100, 20, [1, 0, 0]) }, [100, 100], [200, 200])
    const turn = (hidden) => { Object.defineProperty(document, 'hidden', { value: hidden, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) }
    // What was made before this began goes first.
    turn(true); turn(false)
    paint()
    const counts = [live.size > 0]
    turn(true)
    counts.push(live.size)
    turn(false)
    return [counts, paint()]
  })
  assert.deepEqual(textures, [true, 0])
  assert.deepEqual(seen, [RED, [0, 0, 255]].map((c, i) => i ? c : [255, 0, 255]))
})

test('a trail is as long at any frame rate, and starts empty', () => {
  const length = (hz) => {
    const trail = new Trail(24)
    for (let i = 0; i <= hz * 2; i++) trail.push(i / hz, 0, 1 / hz)
    return trail.pts.at(-1).x - trail.pts[0].x
  }
  for (const hz of [30, 90, 120, 144, 240]) assert.ok(Math.abs(length(hz) - length(60)) < 0.02, `${hz}`)
})

test('particles drift, slow down and are gone after their life', () => {
  const dust = new Particles(2)
  for (let i = 0; i < 3; i++) dust.add(0, 0, 60, 0, 1, [1, 1, 1], 1)
  assert.equal(dust.list.length, 2, 'no more than it may hold')
  dust.update(0.5)
  const { x, vx } = dust.list[0]
  assert.ok(x > 0 && vx < 60)
  dust.update(0.6)
  assert.equal(dust.list.length, 0)
})

test('a number comes near as fast at any frame rate', () => {
  const after = (hz) => { let v = 0; for (let i = 0; i < hz; i++) v = near(v, 1, 2, 1 / hz); return v }
  assert.ok(Math.abs(after(30) - after(144)) < 1e-9)
})

test('light becomes a colour for CSS', () => {
  assert.equal(rgbCss([0, 1, 4]), 'rgba(0,255,255,1)')
  assert.equal(rgbCss([1, 0, 0], 0.5), 'rgba(255,0,0,0.5)')
})

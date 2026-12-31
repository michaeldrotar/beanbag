import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright'
import { held, megabytes, watch } from '../perf/held.js'

let browser, server
before(async () => {
  browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] })
  server = createServer((request, response) => response.setHeader('Content-Type', 'text/html').end('<!doctype html><title>Test</title>'))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
})
after(async () => {
  await browser?.close()
  server?.close()
})

/** What a page holds, in whole megabytes, once it has run `game`. */
async function heldAfter(game) {
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    await page.addInitScript(watch)
    await page.goto(`http://127.0.0.1:${server.address().port}`)
    await page.evaluate(game)
    const { kinds, largest } = await held(page, await context.newCDPSession(page))
    return { ...Object.fromEntries(Object.entries(kinds).map(([kind, bytes]) => [kind, Math.round(megabytes(bytes))])), largest }
  } finally {
    await context.close()
  }
}

test('a texture is as large as its pixels, its smaller copies and its format', async () => {
  const { textures, 'render targets': targets } = await heldAfter(() => {
    const gl = window.gl = document.createElement('canvas').getContext('webgl2')
    const texture = (...size) => {
      const made = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, made)
      gl.texImage2D(gl.TEXTURE_2D, 0, ...size, null)
      return made
    }
    window.kept = [
      texture(gl.RGBA8, 2048, 1536, 0, gl.RGBA, gl.UNSIGNED_BYTE), // 12 MB
      texture(gl.RGBA16F, 1024, 1024, 0, gl.RGBA, gl.HALF_FLOAT), // 8 MB
      texture(gl.RGBA, 1024, 1024, 0, gl.RGBA, gl.UNSIGNED_BYTE), // 4 MB
      texture(gl.R11F_G11F_B10F, 1024, 1024, 0, gl.RGB, gl.FLOAT), // 4 MB
    ]
    gl.bindTexture(gl.TEXTURE_2D, window.kept[0])
    gl.generateMipmap(gl.TEXTURE_2D) // 4 MB more
    gl.bindRenderbuffer(gl.RENDERBUFFER, window.target = gl.createRenderbuffer())
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.RGBA8, 1024, 1024) // 16 MB
  })
  assert.equal(textures, 32)
  assert.equal(targets, 16)
})

test('what the game deletes or lets go of no longer counts', async () => {
  const { textures, sound } = await heldAfter(() => {
    const gl = window.gl = document.createElement('canvas').getContext('webgl2')
    for (const forget of [() => gl.deleteTexture(window.texture), () => { window.texture = undefined }]) {
      gl.bindTexture(gl.TEXTURE_2D, window.texture = gl.createTexture())
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 2048, 2048)
      gl.bindTexture(gl.TEXTURE_2D, null)
      forget()
    }
    new AudioBuffer({ length: 4 * 1048576, sampleRate: 48000 })
  })
  assert.equal(textures, 0)
  assert.equal(sound, 0)
})

test('indices belong to the shape that was chosen last', async () => {
  const { geometry } = await heldAfter(() => {
    const gl = window.gl = document.createElement('canvas').getContext('webgl2'), shape = gl.createVertexArray()
    window.kept = [gl.createBuffer(), gl.createBuffer(), shape]
    gl.bindVertexArray(shape)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, window.kept[0])
    gl.bindVertexArray(null)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, window.kept[1])
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, 2 * 1048576, gl.STATIC_DRAW)
    gl.bindVertexArray(shape)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(1048576), gl.STATIC_DRAW)
  })
  assert.equal(geometry, 6)
})

test('a canvas holds what it was asked to draw with', async () => {
  const canvas = (type, options) => heldAfter(`{
    const canvas = window.kept = document.createElement('canvas')
    canvas.width = canvas.height = 1024
    if (${JSON.stringify(type)}) canvas.getContext(${JSON.stringify(type)}, ${JSON.stringify(options)})
  }`)
  const sizes = await Promise.all([canvas(), canvas('2d'), canvas('webgl2', { depth: false, antialias: false }), canvas('webgl2', { antialias: false }), canvas('webgl2', {})])
  assert.deepEqual(sizes.map(({ canvases }) => canvases), [0, 4, 4, 8, 36])
})

test('a sound counts once, also after the game has read it', async () => {
  const { sound, 'raw data': raw } = await heldAfter(() => {
    const context = new OfflineAudioContext(1, 1, 48000)
    window.kept = [context.createBuffer(2, 1048576, 48000), new AudioBuffer({ length: 1048576, sampleRate: 48000 }), new Float32Array(2 * 1048576)]
    window.kept[0].getChannelData(0).fill(1)
    window.kept[0].getChannelData(0)
  })
  assert.equal(sound, 12)
  assert.equal(raw, 8)
})

test('the largest things say what made them', async () => {
  const { largest } = await heldAfter(`{
    function paint() { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1024; canvas.getContext('2d'); return canvas }
    window.kept = [paint(), paint()]
  }`)
  assert.deepEqual([largest[0].kind, largest[0].what, largest[0].count, largest[0].bytes], ['canvases', '1024x1024', 2, 8 * 1048576])
})

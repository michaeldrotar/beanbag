// What a page itself holds in memory, without the browser around it.

/** Runs in the page before the game does, and notes what it asks the graphics card, canvases and sound for. */
export function watch() {
  const things = new Set(), known = new WeakMap(), canvases = new WeakSet(), read = new WeakMap()
  /** The game's own functions that led here, without those of its libraries. */
  const from = () => {
    const usual = Error.stackTraceLimit
    Error.stackTraceLimit = 40
    const { stack } = new Error()
    Error.stackTraceLimit = usual
    return stack.split('\n').slice(2).filter((line) => !/<anonymous>:\d|node_modules/.test(line)).slice(0, 4)
      .map((line) => line.trim().replace(/^at /, '').replace(/https?:\/\/[^/]+/, '').replace(/\?[^:)]*/, '')).join(' < ')
  }
  // Only by weak links, so that whatever the game lets go of is gone here too.
  const note = (thing, kind, more) => {
    const it = { ref: new WeakRef(thing), kind, from: from(), ...more }
    things.add(it)
    known.set(thing, it)
    return it
  }
  const after = (type, names, then) => {
    for (const name of names) {
      const real = type?.prototype[name]
      if (!real) continue
      type.prototype[name] = function (...args) {
        const result = real.apply(this, args)
        try { then(this, args, result) } catch { /* The game goes on. */ }
        return result
      }
    }
  }

  const GL = window.WebGL2RenderingContext ?? {}
  // Graphics cards store three colours in the room of four.
  const CHANNELS = { R: 1, RG: 2, RGB: 4, RGBA: 4 }
  const BYTES = { RGB565: 2, RGBA4: 2, RGB5_A1: 2, RGB10_A2: 4, RGB10_A2UI: 4, R11F_G11F_B10F: 4, RGB9_E5: 4, SRGB8: 4, SRGB8_ALPHA8: 4, DEPTH_COMPONENT16: 2, DEPTH_COMPONENT24: 4, DEPTH_COMPONENT32F: 4, DEPTH24_STENCIL8: 4, DEPTH32F_STENCIL8: 8, DEPTH_STENCIL: 4, STENCIL_INDEX8: 1 }
  const sized = new Map(Object.entries(BYTES).map(([name, bytes]) => [GL[name], bytes]))
  for (const name in GL) {
    const [, channels, bits] = /^(R|RG|RGB|RGBA)(8|16|32)(?:F|I|UI|_SNORM)?$/.exec(name) ?? []
    if (bits) sized.set(GL[name], CHANNELS[channels] * bits / 8)
  }
  const unsized = new Map([[GL.RED, 1], [GL.LUMINANCE, 1], [GL.ALPHA, 1], [GL.LUMINANCE_ALPHA, 2], [GL.RG, 2], [GL.RGB, 4], [GL.RGBA, 4]])
  const PACKED = [GL.UNSIGNED_SHORT_4_4_4_4, GL.UNSIGNED_SHORT_5_5_5_1, GL.UNSIGNED_SHORT_5_6_5]
  const HALF_FLOAT_OES = 36193
  /** Bytes in a pixel. What isn't known is compressed, mostly to one. */
  const pixel = (format, type) => {
    if (format === GL.DEPTH_COMPONENT) return type === GL.UNSIGNED_SHORT ? 2 : 4
    if (!unsized.has(format)) return sized.get(format) ?? 1
    if (PACKED.includes(type)) return 2
    return unsized.get(format) * (type === GL.FLOAT ? 4 : type === GL.HALF_FLOAT || type === HALF_FLOAT_OES ? 2 : 1)
  }
  const BINDINGS = { TEXTURE_2D: 'TEXTURE_BINDING_2D', TEXTURE_3D: 'TEXTURE_BINDING_3D', TEXTURE_2D_ARRAY: 'TEXTURE_BINDING_2D_ARRAY', TEXTURE_CUBE_MAP: 'TEXTURE_BINDING_CUBE_MAP', RENDERBUFFER: 'RENDERBUFFER_BINDING', ARRAY_BUFFER: 'ARRAY_BUFFER_BINDING', ELEMENT_ARRAY_BUFFER: 'ELEMENT_ARRAY_BUFFER_BINDING', UNIFORM_BUFFER: 'UNIFORM_BUFFER_BINDING', TRANSFORM_FEEDBACK_BUFFER: 'TRANSFORM_FEEDBACK_BUFFER_BINDING', COPY_READ_BUFFER: 'COPY_READ_BUFFER_BINDING', COPY_WRITE_BUFFER: 'COPY_WRITE_BUFFER_BINDING', PIXEL_PACK_BUFFER: 'PIXEL_PACK_BUFFER_BINDING', PIXEL_UNPACK_BUFFER: 'PIXEL_UNPACK_BUFFER_BINDING' }
  const binding = new Map(Object.entries(BINDINGS).map(([name, bound]) => [GL[name], GL[bound]]))
  const isFace = (target) => target >= GL.TEXTURE_CUBE_MAP_POSITIVE_X && target <= GL.TEXTURE_CUBE_MAP_NEGATIVE_Z
  /** Notes the size of one part of whatever is bound to `target`: a level of a texture, or all of it. */
  const size = (gl, target, kind, part, bytes, what) => {
    const thing = gl.getParameter(binding.get(isFace(target) ? GL.TEXTURE_CUBE_MAP : target))
    if (!thing) return
    const it = known.get(thing) ?? note(thing, kind, { gl: new WeakRef(gl), parts: {} })
    it.parts[part] = bytes || 0
    if (what) it.what = what
  }
  const chain = (levels, w, h, d, shrinks) => {
    let pixels = 0
    for (let i = 0; i < levels; i++) pixels += Math.max(1, w >> i) * Math.max(1, h >> i) * (shrinks ? Math.max(1, d >> i) : d)
    return pixels
  }
  for (const type of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
    after(type, ['texImage2D'], (gl, args) => {
      const [target, level, format] = args, long = args.length > 6, source = args[5]
      const w = long ? args[3] : source.videoWidth ?? source.naturalWidth ?? source.displayWidth ?? source.width
      const h = long ? args[4] : source.videoHeight ?? source.naturalHeight ?? source.displayHeight ?? source.height
      size(gl, target, 'textures', `${target}/${level}`, w * h * pixel(format, args[long ? 7 : 4]), level ? '' : `${w}x${h}`)
    })
    after(type, ['texImage3D'], (gl, [target, level, format, w, h, d, , , kind]) => size(gl, target, 'textures', `${target}/${level}`, w * h * d * pixel(format, kind), level ? '' : `${w}x${h}x${d}`))
    after(type, ['compressedTexImage2D'], (gl, [target, level, , w, h, , data]) => size(gl, target, 'textures', `${target}/${level}`, data.byteLength ?? data, level ? '' : `${w}x${h} compressed`))
    after(type, ['texStorage2D'], (gl, [target, levels, format, w, h]) => size(gl, target, 'textures', 'all', chain(levels, w, h, target === GL.TEXTURE_CUBE_MAP ? 6 : 1) * pixel(format), `${w}x${h}`))
    after(type, ['texStorage3D'], (gl, [target, levels, format, w, h, d]) => size(gl, target, 'textures', 'all', chain(levels, w, h, d, target === GL.TEXTURE_3D) * pixel(format), `${w}x${h}x${d}`))
    after(type, ['generateMipmap'], (gl, [target]) => {
      const { parts } = known.get(gl.getParameter(binding.get(target)))
      if (parts.all) return
      // The smaller copies take the place of any that the game made.
      for (const part of Object.keys(parts)) if (!part.endsWith('/0')) delete parts[part]
      parts.copies = Object.values(parts).reduce((sum, bytes) => sum + bytes, 0) / (target === GL.TEXTURE_3D ? 7 : 3)
    })
    after(type, ['renderbufferStorage'], (gl, [target, format, w, h]) => size(gl, target, 'render targets', 'all', w * h * pixel(format), `${w}x${h}`))
    after(type, ['renderbufferStorageMultisample'], (gl, [target, samples, format, w, h]) => size(gl, target, 'render targets', 'all', Math.max(1, samples) * w * h * pixel(format), `${w}x${h} x${samples}`))
    after(type, ['bufferData'], (gl, [target, data]) => size(gl, target, 'geometry', 'all', typeof data === 'number' ? data : data.byteLength))
    after(type, ['deleteTexture', 'deleteBuffer', 'deleteRenderbuffer'], (gl, [thing]) => things.delete(known.get(thing)))
  }

  // A canvas takes no room before it is asked for something to draw with.
  for (const type of [window.HTMLCanvasElement, window.OffscreenCanvas]) {
    after(type, ['getContext'], (canvas, args, context) => {
      if (!context || canvases.has(canvas)) return
      canvases.add(canvas)
      note(canvas, 'canvases', { context: new WeakRef(context) })
    })
  }
  /** One picture, and what WebGL keeps beside it to sort by depth and smooth edges. */
  const canvasBytes = ({ width, height }, context) => {
    const { depth, stencil, antialias } = context?.getContextAttributes?.() ?? {}, picture = width * height * 4
    if (!context?.drawArrays || context.isContextLost()) return picture
    const target = context.DRAW_FRAMEBUFFER ?? GL.FRAMEBUFFER, bound = context.getParameter(GL.FRAMEBUFFER_BINDING)
    context.bindFramebuffer(target, null)
    const samples = antialias ? context.getParameter(GL.SAMPLES) : 0
    context.bindFramebuffer(target, bound)
    return picture * (1 + samples + (depth || stencil ? samples || 1 : 0))
  }

  const sound = (buffer) => note(buffer, 'sound')
  after(window.BaseAudioContext, ['createBuffer'], (_, args, buffer) => sound(buffer))
  after(window.BaseAudioContext, ['decodeAudioData'], (_, args, made) => made.then(sound, () => {}))
  after(window.OfflineAudioContext, ['startRendering'], (_, args, made) => made.then(sound, () => {}))
  if (window.AudioBuffer) window.AudioBuffer = new Proxy(AudioBuffer, { construct(type, args) { const buffer = new type(...args); sound(buffer); return buffer } })
  // The browser counts a channel as raw data too, once the game has asked for it.
  after(window.AudioBuffer, ['getChannelData'], (buffer, [channel]) => read.set(buffer, (read.get(buffer) ?? new Set()).add(channel)))

  window.__held = () => {
    const held = [], bytesOf = {
      canvases: (canvas, { context }) => canvasBytes(canvas, context.deref()),
      sound: (buffer) => buffer.length * buffer.numberOfChannels * 4,
    }
    for (const it of things) {
      const thing = it.ref.deref()
      if (!thing) things.delete(it)
      else if (!it.gl || it.gl.deref()?.isContextLost() === false) {
        held.push({
          kind: it.kind, from: it.from,
          what: it.kind === 'canvases' ? `${thing.width}x${thing.height}` : it.kind === 'sound' ? `${thing.duration.toFixed(1)}s` : it.what ?? '',
          bytes: bytesOf[it.kind]?.(thing, it) ?? Object.values(it.parts).reduce((sum, bytes) => sum + bytes, 0),
          raw: (read.get(thing)?.size ?? 0) * 4 * (thing.length ?? 0),
        })
      }
    }
    return held
  }
}

const KINDS = ['textures', 'render targets', 'geometry', 'canvases', 'sound', 'code and objects', 'raw data']

/** Adds up what the page holds now, in bytes by kind, and lists the largest things. `tab` is its CDP session. */
export async function held(page, tab, most = 12) {
  // What is let go of in one round can let go of more in the next.
  for (let i = 0; i < 3; i++) {
    await tab.send('HeapProfiler.collectGarbage')
    await page.waitForTimeout(150)
  }
  const { usedSize, backingStorageSize = 0 } = await tab.send('Runtime.getHeapUsage')
  // Pages inside the page too, where the browser allows a look.
  const items = (await Promise.all(page.frames().map((frame) => frame.evaluate(() => window.__held?.() ?? []).catch(() => [])))).flat()
  const sum = (list, key = 'bytes') => list.reduce((all, one) => all + one[key], 0)
  const kinds = Object.fromEntries(KINDS.map((kind) => [kind, sum(items.filter((item) => item.kind === kind))]))
  kinds['code and objects'] = usedSize
  kinds['raw data'] = Math.max(0, backingStorageSize - sum(items, 'raw'))
  const alike = Object.values(Object.groupBy(items, ({ kind, what, from }) => [kind, what, from].join('|')))
  const largest = alike.map((list) => ({ ...list[0], count: list.length, bytes: sum(list) })).sort((a, b) => b.bytes - a.bytes).slice(0, most)
  return { kinds, total: Object.values(kinds).reduce((a, b) => a + b, 0), largest }
}

export const megabytes = (bytes) => bytes / 1048576

/** A line for each of the largest things. */
export const listed = (largest) => largest.map(({ kind, what, from, count, bytes }) => `${megabytes(bytes).toFixed(1).padStart(7)} MB  ${count}x  ${kind} ${what} | ${from}`.slice(0, 280)).join('\n')

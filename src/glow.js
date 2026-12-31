/** @typedef {import('./glow.d.ts').RGB} RGB */
/** @typedef {import('./glow.d.ts').Table} Table */
/** @typedef {{ frame: WebGLFramebuffer, texture: WebGLTexture, w: number, h: number }} Target */
/** @typedef {{ s: string, x: number, y: number, size: number, font: number, css: string, align: CanvasTextAlign, weight: number }} Word */

export const TAU = Math.PI * 2
/** @type {typeof import('./glow.d.ts').clamp} */
export const clamp = (v, low = 0, high = 1) => Math.min(high, Math.max(low, v))
/** @type {typeof import('./glow.d.ts').ease} */
export const ease = (k) => k * k * (3 - 2 * k)
/** @type {typeof import('./glow.d.ts').near} */
export const near = (v, to, speed, dt) => to + (v - to) * Math.exp(-speed * dt)
/** @type {typeof import('./glow.d.ts').mix} */
export const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
/** @type {typeof import('./glow.d.ts').scale} */
export const scale = (c, k) => [c[0] * k, c[1] * k, c[2] * k]
/** @type {typeof import('./glow.d.ts').rgbCss} */
export const rgbCss = (c, alpha = 1) => `rgba(${c.map((v) => Math.round(255 * clamp(v) ** (1 / 2.2))).join()},${+alpha.toFixed(2)})`

/** Numbers that describe a shape, and how many shapes there is room for at first. */
const FLOATS = 16, ROOM = 512
/** Pieces in the band that a large ring is drawn with. */
const BAND = 64
/** So few other shapes between two large rings are drawn with the band's pieces too, as one lot. */
const FEW = 24
/** Vectors that a shader pass can be given. */
const PARAMS = 16
/** The layer of words grows in steps of this many of the screen's pixels, with as much to spare around them. */
const STEP = 64

const SHAPE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 q;
layout(location=1) in vec4 A; // p0, p1
layout(location=2) in vec4 B; // radius, thickness, glow, kind; 1.25: a ring for which q runs along it and across it
layout(location=3) in vec4 C; // a0, span or second radius, glow strength, occlusion
layout(location=4) in vec4 D; // rgb, alpha
uniform vec4 uCam; // x, y, scale, pixel ratio
uniform vec4 uRes; // width, height, centre x, centre y (css px)
out vec2 vP; flat out vec4 vA, vB, vC, vD; flat out float vAA;
void main(){
  float pad = B.x + B.y + B.z + 2.0 / uCam.z;
  vec2 w;
  if (B.w < 0.5) {
    vec2 d = A.zw - A.xy; float L = length(d);
    vec2 t = L > 1e-6 ? d / L : vec2(1.0, 0.0); vec2 n = vec2(-t.y, t.x);
    vec2 m = (A.xy + A.zw) * 0.5;
    w = m + t * q.x * (L * 0.5 + pad) + n * q.y * pad;
  } else if (B.w > 2.5 && B.w < 3.5) {
    vec2 d = A.zw - A.xy; float L = max(length(d), 1e-6); vec2 t = d / L;
    w = (A.xy + A.zw) * 0.5 + d * 0.5 * q.x + vec2(-t.y, t.x) * q.y * pad;
  } else if (B.w > 1.1 && B.w < 1.5) {
    // Only the part of the ring that is there, not the square around all of it.
    float p = pad - B.x, half_ = C.y * 0.5 + asin(min(p / B.x, 1.0)), pi = 3.14159265;
    float a = C.x + C.y * 0.5 + min(half_, pi) * (half_ >= pi && q.x > 0.999 ? -1.0 : q.x);
    w = A.xy + vec2(cos(a), sin(a)) * (q.y > 0.0 ? (B.x + p) / cos(pi / ${BAND}.0) : B.x - p);
  } else w = A.xy + q * pad;
  vP = w; vA = A; vB = B; vC = C; vD = D; vAA = 0.75 / (uCam.z * uCam.w);
  vec2 px = (w - uCam.xy) * uCam.z + uRes.zw;
  gl_Position = vec4(px.x / uRes.x * 2.0 - 1.0, 1.0 - px.y / uRes.y * 2.0, 0.0, 1.0);
}`

const SHAPE_FS = `#version 300 es
precision highp float;
in vec2 vP; flat in vec4 vA, vB, vC, vD; flat in float vAA;
out vec4 o;
float seg(vec2 p, vec2 a, vec2 b){ vec2 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-9),0.,1.); return length(pa-ba*h); }
void main(){
  float d;
  if (vB.w < 0.5) { d = seg(vP, vA.xy, vA.zw) - vB.x; if (vB.y > 0.0) d = abs(d) - vB.y; }
  else if (vB.w < 1.5) {
    vec2 p = vP - vA.xy; float half_ = vC.y * 0.5; float mid = vC.x + half_;
    float c = cos(mid), s = sin(mid); p = vec2(c*p.x + s*p.y, -s*p.x + c*p.y); p.y = abs(p.y);
    vec2 e = vec2(cos(half_), sin(half_));
    float ang = atan(p.y, p.x);
    d = (vC.y >= 6.2831 || ang <= half_) ? abs(length(p) - vB.x) : length(p - e * vB.x);
    d -= vB.y;
  } else if (vB.w > 3.5) {
    d = max(length(vP - vA.xy) - vB.x, length(vP - vA.zw) - vC.y); if (vB.y > 0.0) d = abs(d) - vB.y;
  } else if (vB.w > 2.5) {
    vec2 t = normalize(vA.zw - vA.xy); vec2 p = vP - vA.xy; d = abs(p.x * -t.y + p.y * t.x) - vB.x;
  } else {
    vec2 p = vP - vA.xy; float n = vA.z; float an = 3.14159265 / n;
    float a = atan(p.y, p.x) - vC.x; a = mod(a, 2.0*an) - an;
    d = length(p) * cos(a) - vB.x * cos(an);
    if (vB.y > 0.0) d = abs(d) - vB.y;
  }
  float core = clamp(0.5 - d / (2.0 * vAA), 0.0, 1.0);
  float halo = 0.0;
  if (vB.z > 0.0) { float h = clamp(1.0 - max(d, 0.0) / vB.z, 0.0, 1.0); h *= h; halo = h * h * vC.z * 0.75; }
  float a = vD.a;
  o = vec4(vD.rgb * a * (core + halo * (1.0 - core)), core * a * vC.w);
}`

const PASS_VS = `#version 300 es
layout(location=0) in vec2 q; out vec2 uv; void main(){ uv=q*.5+.5; gl_Position=vec4(q,0.,1.); }`

const DOWN = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D t; uniform vec2 px; uniform float first;
vec3 s(vec2 d){ vec3 c = texture(t, uv + d*px).rgb; if(first>.5){ float l=max(c.r,max(c.g,c.b)); c*= l>0.? min(l*1.15,1.0):1.; c=min(c,vec3(12.)); } return c; }
void main(){ vec3 c = s(vec2(0.))*4.; c+=s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)); o=vec4(c/8.,1.); }`

const UP = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D t; uniform vec2 px;
void main(){ vec3 c=vec3(0.);
c+=texture(t,uv+vec2(-2.,0.)*px).rgb+texture(t,uv+vec2(2.,0.)*px).rgb+texture(t,uv+vec2(0.,-2.)*px).rgb+texture(t,uv+vec2(0.,2.)*px).rgb;
c+=2.*(texture(t,uv+vec2(-1.,1.)*px).rgb+texture(t,uv+vec2(1.,1.)*px).rgb+texture(t,uv+vec2(-1.,-1.)*px).rgb+texture(t,uv+vec2(1.,-1.)*px).rgb);
o=vec4(c/12.,1.); }`

/** @param {string} finish */
const last = (finish) => `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D t, b; uniform float bloom, time, fade, vig; uniform vec3 tint;
${finish}
void main(){ vec3 c=texture(t,uv).rgb+texture(b,uv).rgb*bloom;
vec2 v=uv-.5; c*=1.-vig*dot(v,v)*1.1; c=mix(tint,c,fade); o=vec4(finish(c),1.); }`

const PASS_HEAD = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform vec4 uCam, uRes; uniform float uT; uniform vec4 uP[${PARAMS}]; uniform sampler2D uSoft0, uSoft1;
vec4 look(int i, vec2 at){ return i == 0 ? textureLod(uSoft0, at, 0.) : textureLod(uSoft1, at, 0.); }
vec4 soft(int i){ return look(i, uv); }
vec2 world(){ vec2 px = vec2(uv.x, 1.-uv.y) * uRes.xy; return (px - uRes.zw) / uCam.z + uCam.xy; }
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
`

/** @type {typeof import('./glow.d.ts').Glow} */
export const Glow = class {
  t = 0
  w = 1
  h = 1
  free = { left: 0, top: 0, right: 1, bottom: 1 }
  cam = { x: 0, y: 0, s: 1 }
  mid = { x: 0, y: 0 }
  fade = 1
  /** @type {RGB} */
  fadeTo = [0, 0, 0]
  bloom = 0.55
  vignette = 1
  alpha = 1
  quality = 1
  /** @type {WebGL2RenderingContext} */
  gl

  #canvas
  #over
  #ink
  #font
  #helpers
  /** How light is kept for the bloom: in half the bytes of the picture itself, where the graphics card can draw to those. */
  #blurred
  #dpr = 1

  /** The shapes waiting to be drawn. */
  #data = new Float32Array(ROOM * FLOATS)
  #n = 0
  /** Bytes that the graphics card has set aside for shapes. */
  #room = this.#data.byteLength
  /** Where they change between large rings and all others. @type {number[]} */
  #turns = []
  #shapes
  #corners
  #band
  #buffer
  #quad

  #shape
  #down
  #up
  #last
  /** @type {Map<string, WebGLProgram>} */
  #passes = new Map()
  /** @type {Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>} */
  #places = new Map()
  #params = new Float32Array(PARAMS * 4)

  /** @type {Target | undefined} */
  #picture
  /** Nothing has been drawn to the picture since `begin`. */
  #fresh = true
  /** Ever smaller copies of the picture, for the bloom. @type {Target[]} */
  #chain = []
  /** @type {(Target | undefined)[]} */
  #soft = []
  /** @type {Map<Table, WebGLTexture>} */
  #tables = new Map()
  /** The soft pictures and tables that this frame has used. @type {Set<number | Table>} */
  #used = new Set()

  /** @type {Word[]} */
  #words = []
  /** What the layer of words shows now, or null if it has to be written again. @type {string | null} */
  #written = null
  /** The part of the screen that the layer covers, in the screen's pixels. */
  #sheet = { x: 0, y: 0, w: 0, h: 0 }

  /** @param {HTMLCanvasElement} canvas @param {HTMLCanvasElement} over @param {import('./glow.d.ts').Style} style */
  constructor(canvas, over, { finish, helpers = '', font }) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' })
    if (!gl) throw new Error('webgl2')
    this.gl = gl
    this.#canvas = canvas
    this.#over = over
    this.#ink = /** @type {CanvasRenderingContext2D} */ (over.getContext('2d'))
    this.#font = font
    this.#helpers = helpers
    this.#blurred = gl.getExtension('EXT_color_buffer_float') ? gl.R11F_G11F_B10F : gl.RGBA16F
    gl.getExtension('EXT_color_buffer_half_float')
    gl.getExtension('OES_texture_float_linear')
    this.#shape = this.#link(SHAPE_VS, SHAPE_FS)
    this.#down = this.#link(PASS_VS, DOWN)
    this.#up = this.#link(PASS_VS, UP)
    this.#last = this.#link(PASS_VS, last(finish))
    this.#corners = this.#points([-1, -1, 1, -1, -1, 1, 1, 1])
    const strip = this.#points(Array.from({ length: BAND + 1 }, (_, i) => [(i / BAND) * 2 - 1, -1, (i / BAND) * 2 - 1, 1]).flat())
    this.#buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer)
    gl.bufferData(gl.ARRAY_BUFFER, this.#data.byteLength, gl.DYNAMIC_DRAW)
    this.#quad = this.#layout(this.#corners, 0)
    this.#shapes = this.#layout(this.#corners, 4)
    this.#band = this.#layout(strip, 4)
    // What was written before its font arrived is written again.
    document.fonts.addEventListener('loadingdone', () => { this.#written = null })
    // The canvas keeps the last frame, and nobody sees another until the page is back.
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.#rest() })
    this.resize()
  }

  /** @param {number[]} list */
  #points(list) {
    const { gl } = this, buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list), gl.STATIC_DRAW)
    return buffer
  }

  /** Corners, and how many vectors each shape brings along. @param {WebGLBuffer} corners @param {number} own */
  #layout(corners, own) {
    const { gl } = this, layout = gl.createVertexArray()
    gl.bindVertexArray(layout)
    gl.bindBuffer(gl.ARRAY_BUFFER, corners)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    for (let i = 1; i <= own; i++) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribDivisor(i, 1)
    }
    return layout
  }

  /** @param {string} vs @param {string} fs */
  #link(vs, fs) {
    const { gl } = this, program = gl.createProgram()
    for (const [type, source] of /** @type {const} */ ([[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]])) {
      const shader = /** @type {WebGLShader} */ (gl.createShader(type))
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader')
      gl.attachShader(program, shader)
      // It goes with the program.
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    this.#places.set(program, new Map())
    return program
  }

  /** @param {WebGLProgram} program @param {string} name */
  #at(program, name) {
    const places = /** @type {Map<string, WebGLUniformLocation | null>} */ (this.#places.get(program))
    if (!places.has(name)) places.set(name, this.gl.getUniformLocation(program, name))
    return places.get(name) ?? null
  }

  /** @param {number} w @param {number} h @param {GLenum} kept @param {Float32Array | null} data */
  #texture(w, h, kept, data = null) {
    const { gl } = this, texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, kept, w, h, 0, kept === gl.RGBA16F ? gl.RGBA : gl.RGB, gl.FLOAT, data)
    for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.LINEAR)
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE)
    return texture
  }

  /** @param {number} w @param {number} h @param {GLenum} kept @returns {Target} */
  #target(w, h, kept) {
    const { gl } = this, texture = this.#texture(w, h, kept), frame = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    return { frame, texture, w, h }
  }

  /** @param {Target | undefined} target */
  #free(target) {
    if (!target) return
    this.gl.deleteFramebuffer(target.frame)
    this.gl.deleteTexture(target.texture)
  }

  /** @param {Target} target */
  #into({ frame, w, h }) {
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, frame)
    this.gl.viewport(0, 0, w, h)
  }

  resize() {
    const canvas = this.#canvas, w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight
    const dpr = Math.min(devicePixelRatio || 1, 2) * this.quality
    if (w === this.w && h === this.h && dpr === this.#dpr && canvas.width === Math.round(w * dpr)) return
    this.w = w
    this.h = h
    this.#dpr = dpr
    this.#written = null
    this.#sheet = { x: 0, y: 0, w: 0, h: 0 }
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    this.#rest()
  }

  /** Lets go of all that a frame is drawn with. The next one makes it again. */
  #rest() {
    for (const target of [this.#picture, ...this.#chain, ...this.#soft]) this.#free(target)
    this.#picture = undefined
    this.#chain = []
    this.#soft = []
  }

  #make() {
    let { width: w, height: h } = this.#canvas
    this.#picture = this.#target(w, h, this.gl.RGBA16F)
    for (let i = 0; i < 6 && Math.min(w, h) > 16; i++) {
      w = Math.max(1, w >> 1)
      h = Math.max(1, h >> 1)
      this.#chain.push(this.#target(w, h, this.#blurred))
    }
  }

  /** @param {number} halfW @param {number} halfH */
  fit(halfW, halfH, x = 0, y = 0, margin = 12) {
    const { left, top, right, bottom } = this.free
    const w = Math.max(40, right - left - margin * 2), h = Math.max(40, bottom - top - margin * 2)
    this.look(x, y, Math.min(w / (2 * halfW), h / (2 * halfH)), (left + right) / 2, (top + bottom) / 2)
  }

  /** @param {number} x @param {number} y @param {number} s */
  look(x, y, s, midX = this.w / 2, midY = this.h / 2) {
    this.flush()
    this.cam = { x, y, s }
    this.mid = { x: midX, y: midY }
  }

  /** @param {number} x @param {number} y */
  toWorld(x, y) {
    const { cam, mid } = this
    return { x: (x - mid.x) / cam.s + cam.x, y: (y - mid.y) / cam.s + cam.y }
  }

  /** @param {number} x @param {number} y */
  toScreen(x, y) {
    const { cam, mid } = this
    return { x: (x - cam.x) * cam.s + mid.x, y: (y - cam.y) * cam.s + mid.y }
  }

  /** @param {number} t */
  begin(t) {
    if (!this.#picture) this.#make()
    this.t = t
    this.#n = 0
    this.#turns = []
    this.alpha = 1
    this.#fresh = true
  }

  open() {
    const { gl } = this
    this.#into(/** @type {Target} */ (this.#picture))
    if (this.#fresh) {
      gl.clearColor(0, 0, 0, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
      this.#fresh = false
    }
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  }

  /**
   * @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1
   * @param {number} r @param {number} th @param {number} glow @param {number} kind
   * @param {number} a0 @param {number} span @param {number} strength @param {number} hides
   * @param {RGB} c @param {number} a
   */
  #push(x0, y0, x1, y1, r, th, glow, kind, a0, span, strength, hides, c, a) {
    const alpha = a * this.alpha
    if (alpha <= 0.002) return
    // A ring much wider than it is thick leaves most of the square around it empty.
    const ring = kind === 1 && r * this.cam.s > 150 && th + glow < r * 0.6, turns = this.#turns
    if (ring !== turns.length % 2 > 0) {
      if (ring && turns.length && this.#n - turns[turns.length - 1] < FEW) turns.pop()
      // From the band back to the square, unless the next ring comes soon.
      else turns.push(this.#n)
    }
    let i = this.#n++ * FLOATS
    if (i === this.#data.length) {
      const more = new Float32Array(i * 2)
      more.set(this.#data)
      this.#data = more
    }
    const d = this.#data
    d[i++] = x0; d[i++] = y0; d[i++] = x1; d[i++] = y1
    d[i++] = r; d[i++] = th; d[i++] = glow; d[i++] = ring ? 1.25 : kind
    d[i++] = a0; d[i++] = span; d[i++] = strength; d[i++] = hides
    d[i++] = c[0]; d[i++] = c[1]; d[i++] = c[2]; d[i] = alpha
  }

  /** @param {number} x @param {number} y @param {number} r @param {RGB} c */
  disc(x, y, r, c, a = 1, glow = 0, strength = 0.6, hides = 0) {
    this.#push(x, y, x, y, r, 0, glow, 0, 0, 0, strength, hides, c, a)
  }

  /** @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 @param {number} r @param {RGB} c */
  line(x0, y0, x1, y1, r, c, a = 1, glow = 0, strength = 0.6, hides = 0) {
    this.#push(x0, y0, x1, y1, r, 0, glow, 0, 0, 0, strength, hides, c, a)
  }

  /** @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 @param {number} r @param {RGB} c */
  strip(x0, y0, x1, y1, r, c, a = 1, glow = 0, strength = 0.6, hides = 0) {
    this.#push(x0, y0, x1, y1, r, 0, glow, 3, 0, 0, strength, hides, c, a)
  }

  /** @param {number} x @param {number} y @param {number} r @param {number} th @param {RGB} c */
  ring(x, y, r, th, c, a = 1, glow = 0, strength = 0.6, hides = 0) {
    this.#push(x, y, 0, 0, r, th, glow, 1, 0, 6.2832, strength, hides, c, a)
  }

  /** @param {number} x @param {number} y @param {number} r @param {number} th @param {number} from @param {number} span @param {RGB} c */
  arc(x, y, r, th, from, span, c, a = 1, glow = 0, strength = 0.6, hides = 0) {
    this.#push(x, y, 0, 0, r, th, glow, 1, Math.min(from, from + span), Math.min(Math.abs(span), 6.2832), strength, hides, c, a)
  }

  /** @param {number} x @param {number} y @param {number} r @param {number} sides @param {number} turn @param {RGB} c */
  poly(x, y, r, sides, turn, c, a = 1, th = 0, glow = 0, strength = 0.6, hides = 0) {
    this.#push(x, y, sides, 0, r, th, glow, 2, turn, 0, strength, hides, c, a)
  }

  /** @param {number} x0 @param {number} y0 @param {number} r0 @param {number} x1 @param {number} y1 @param {number} r1 @param {RGB} c */
  lens(x0, y0, r0, x1, y1, r1, c, a = 1, th = 0, glow = 0, strength = 0.6, hides = 0) {
    this.#push(x0, y0, x1, y1, r0, th, glow, 4, 0, r1, strength, hides, c, a)
  }

  /** @param {string} s @param {number} x @param {number} y @param {number} size @param {RGB} c @param {CanvasTextAlign} align */
  text(s, x, y, size, c, a = 1, align = 'center', weight = 400, font = size) {
    if (a * this.alpha < 0.01) return
    this.#words.push({ s, ...this.toScreen(x, y), size, font, css: rgbCss(c, a * this.alpha), align, weight })
  }

  flush() {
    if (!this.#n) return
    const { gl } = this, turns = this.#turns, data = this.#data
    this.open()
    gl.useProgram(this.#shape)
    this.#camera(this.#shape)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer)
    if (data.byteLength > this.#room) {
      this.#room = data.byteLength
      gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW)
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, this.#n * FLOATS)
    turns.push(this.#n)
    let from = 0
    turns.forEach((to, k) => {
      if (to > from) {
        gl.bindVertexArray(k % 2 ? this.#band : this.#shapes)
        for (let i = 0; i < 4; i++) gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, FLOATS * 4, (from * FLOATS + i * 4) * 4)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, k % 2 ? BAND * 2 + 2 : 4, to - from)
      }
      from = to
    })
    this.#turns = []
    this.#n = 0
  }

  /** @param {WebGLProgram} program */
  #camera(program) {
    const { gl, cam, mid } = this
    gl.uniform4f(this.#at(program, 'uCam'), cam.x, cam.y, cam.s, this.#dpr)
    gl.uniform4f(this.#at(program, 'uRes'), this.w, this.h, mid.x, mid.y)
  }

  /** @param {string} body @param {readonly (readonly number[])[]} params @param {readonly (string | Table)[]} soft */
  shade(body, params = [], soft = []) {
    this.flush()
    const { gl } = this
    gl.disable(gl.BLEND)
    soft.forEach((what, i) => {
      gl.activeTexture(gl.TEXTURE0 + i)
      gl.bindTexture(gl.TEXTURE_2D, typeof what === 'string' ? this.#soften(i, what, params) : this.#table(what))
    })
    gl.activeTexture(gl.TEXTURE0)
    this.open()
    this.#pass(body, params)
  }

  /** @param {number} i @param {string} body @param {readonly (readonly number[])[]} params */
  #soften(i, body, params) {
    const { gl } = this, target = this.#soft[i] ??= this.#target(Math.ceil(this.w / 2), Math.ceil(this.h / 2), gl.RGBA16F)
    this.#used.add(i)
    this.#into(target)
    // Not to be read while it is drawn.
    gl.bindTexture(gl.TEXTURE_2D, null)
    this.#pass(body, params)
    return target.texture
  }

  /** @param {Table} table */
  #table(table) {
    const texture = this.#tables.get(table) ?? this.#texture(table.w, table.h, this.gl.RGBA16F, table.data)
    this.#used.add(table)
    this.#tables.set(table, texture)
    return texture
  }

  /** @param {string} body @param {readonly (readonly number[])[]} params */
  #pass(body, params) {
    const { gl } = this
    let program = this.#passes.get(body)
    if (!program) {
      program = this.#link(PASS_VS, PASS_HEAD + this.#helpers + body)
      this.#passes.set(body, program)
      gl.useProgram(program)
      for (const i of [0, 1]) gl.uniform1i(this.#at(program, `uSoft${i}`), i)
    }
    gl.useProgram(program)
    this.#camera(program)
    gl.uniform1f(this.#at(program, 'uT'), this.t % 3600)
    this.#params.fill(0)
    params.forEach((four, i) => four.forEach((v, k) => { this.#params[i * 4 + k] = v }))
    gl.uniform4fv(this.#at(program, 'uP'), this.#params)
    gl.bindVertexArray(this.#quad)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  end() {
    this.flush()
    if (this.#fresh) this.open()
    const { gl } = this, picture = /** @type {Target} */ (this.#picture), chain = this.#chain
    gl.disable(gl.BLEND)
    gl.bindVertexArray(this.#quad)
    gl.useProgram(this.#down)
    chain.forEach((target, i) => {
      const from = chain[i - 1] ?? picture
      this.#into(target)
      gl.bindTexture(gl.TEXTURE_2D, from.texture)
      gl.uniform2f(this.#at(this.#down, 'px'), 1 / from.w, 1 / from.h)
      gl.uniform1f(this.#at(this.#down, 'first'), i ? 0 : 1)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    })
    gl.useProgram(this.#up)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    for (let i = chain.length - 1; i > 0; i--) {
      this.#into(chain[i - 1])
      gl.bindTexture(gl.TEXTURE_2D, chain[i].texture)
      gl.uniform2f(this.#at(this.#up, 'px'), 0.5 / chain[i].w, 0.5 / chain[i].h)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    gl.disable(gl.BLEND)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, this.#canvas.width, this.#canvas.height)
    const program = this.#last
    gl.useProgram(program)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, chain[0].texture)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, picture.texture)
    gl.uniform1i(this.#at(program, 't'), 0)
    gl.uniform1i(this.#at(program, 'b'), 1)
    gl.uniform1f(this.#at(program, 'bloom'), (this.bloom * 2.2) / chain.length)
    gl.uniform1f(this.#at(program, 'time'), this.t % 100)
    gl.uniform1f(this.#at(program, 'fade'), this.fade)
    gl.uniform1f(this.#at(program, 'vig'), this.vignette)
    gl.uniform3f(this.#at(program, 'tint'), ...this.fadeTo)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    this.#tidy()
    this.#write()
  }

  /** Lets go of what this frame had no use for. */
  #tidy() {
    this.#soft.forEach((target, i) => {
      if (this.#used.has(i)) return
      this.#free(target)
      this.#soft[i] = undefined
    })
    for (const [table, texture] of this.#tables) {
      if (this.#used.has(table)) continue
      this.gl.deleteTexture(texture)
      this.#tables.delete(table)
    }
    this.#used.clear()
  }

  /** Words that stay as they are need no drawing. The layer is only as large as they need, and isn't there without any. */
  #write() {
    const words = this.#words, ink = this.#ink, over = this.#over
    this.#words = []
    // Less than a tenth of a pixel is no change.
    const now = words.length ? JSON.stringify([this.fade.toFixed(3), words], (_, v) => typeof v === 'number' ? Math.round(v * 20) : v) : ''
    if (now === this.#written) return
    this.#written = now
    const ratio = Math.min(devicePixelRatio || 1, 2)
    /** @param {Word} word */
    const ready = ({ weight, font, align }) => {
      ink.textBaseline = 'middle'
      ink.font = `${weight} ${font}px ${this.#font}`
      ink.textAlign = align
    }
    const box = { left: Infinity, top: Infinity, right: 0, bottom: 0 }
    for (const word of words) {
      ready(word)
      const size = ink.measureText(word.s), k = word.size / word.font
      box.left = Math.min(box.left, word.x - size.actualBoundingBoxLeft * k)
      box.top = Math.min(box.top, word.y - size.actualBoundingBoxAscent * k)
      box.right = Math.max(box.right, word.x + size.actualBoundingBoxRight * k)
      box.bottom = Math.max(box.bottom, word.y + size.actualBoundingBoxDescent * k)
    }
    this.#cover(box, ratio)
    const { x, y, w, h } = this.#sheet
    over.style.display = w ? '' : 'none'
    if (!w) return
    ink.setTransform(1, 0, 0, 1, 0, 0)
    ink.clearRect(0, 0, w, h)
    ink.globalAlpha = this.fade
    for (const word of words) {
      ready(word)
      ink.fillStyle = word.css
      const k = (ratio * word.size) / word.font
      ink.setTransform(k, 0, 0, k, ratio * word.x - x, ratio * word.y - y)
      ink.fillText(word.s, 0, 0)
    }
  }

  /** Lays the layer over this part of the page. It stays where it is while that will do. @param {{ left: number, top: number, right: number, bottom: number }} box @param {number} ratio */
  #cover({ left, top, right, bottom }, ratio) {
    const across = Math.round(this.w * ratio), down = Math.round(this.h * ratio), sheet = this.#sheet
    /** From where to where, in the screen's pixels, with this much to spare. @param {number} spare */
    const span = (spare) => {
      const x = Math.max(0, Math.floor(left * ratio / STEP - spare) * STEP), y = Math.max(0, Math.floor(top * ratio / STEP - spare) * STEP)
      return { x, y, w: Math.max(0, Math.min(across, Math.ceil(right * ratio / STEP + spare) * STEP) - x), h: Math.max(0, Math.min(down, Math.ceil(bottom * ratio / STEP + spare) * STEP) - y) }
    }
    const need = span(0), want = right > left ? span(1) : { x: 0, y: 0, w: 0, h: 0 }
    if (!want.w || !want.h) want.w = want.h = 0
    const fits = sheet.x <= need.x && sheet.y <= need.y && sheet.x + sheet.w >= need.x + need.w && sheet.y + sheet.h >= need.y + need.h
    if (want.w && fits && sheet.w * sheet.h <= want.w * want.h * 2) return
    this.#sheet = want
    const { style } = this.#over
    this.#over.width = want.w
    this.#over.height = want.h
    style.left = `${want.x / ratio}px`
    style.top = `${want.y / ratio}px`
    style.width = `${want.w / ratio}px`
    style.height = `${want.h / ratio}px`
  }
}

/** @type {typeof import('./glow.d.ts').Particles} */
export const Particles = class {
  /** @type {import('./glow.d.ts').Particle[]} */
  list = []
  #max
  constructor(max = 900) {
    this.#max = max
  }
  /** @param {number} x @param {number} y @param {number} vx @param {number} vy @param {number} r @param {RGB} c */
  add(x, y, vx, vy, r, c, life = 0.8, drag = 2) {
    if (this.list.length < this.#max) this.list.push({ x, y, vx, vy, r, c, t: 0, life, drag })
  }
  /** @param {number} x @param {number} y @param {number} n @param {number} speed @param {number} r @param {RGB} c */
  burst(x, y, n, speed, r, c, life = 0.8, from = 0, span = TAU) {
    for (let i = 0; i < n; i++) {
      const a = from + Math.random() * span, s = speed * (0.25 + Math.random() * 0.9)
      this.add(x, y, Math.cos(a) * s, Math.sin(a) * s, r * (0.5 + Math.random()), c, life * (0.5 + Math.random() * 0.8))
    }
  }
  /** @param {number} dt */
  update(dt) {
    for (const p of this.list) {
      const k = Math.exp(-p.drag * dt)
      p.t += dt
      p.vx *= k
      p.vy *= k
      p.x += p.vx * dt
      p.y += p.vy * dt
    }
    this.list = this.list.filter((p) => p.t < p.life)
  }
  /** @param {import('./glow.d.ts').Glow} glow */
  draw(glow) {
    for (const p of this.list) {
      const k = 1 - p.t / p.life
      glow.disc(p.x, p.y, p.r * (0.4 + 0.6 * k), p.c, k, p.r * 4, 0.5)
    }
  }
}

/** Seconds between the points of a trail. */
const SPACING = 1 / 60
/** @type {typeof import('./glow.d.ts').Trail} */
export const Trail = class {
  /** @type {{ x: number, y: number }[]} */
  pts = []
  #due = SPACING
  #most
  constructor(most = 22) {
    this.#most = most
  }
  /** @param {number} x @param {number} y @param {number} dt */
  push(x, y, dt) {
    const { pts } = this
    this.#due += dt
    // Frames are never exactly on time.
    const n = Math.floor((this.#due + 0.002) / SPACING)
    // In between, the newest point keeps up.
    if (!n) return void (pts[pts.length - 1] = { x, y })
    this.#due = clamp(this.#due - n * SPACING, 0, SPACING / 2)
    const from = pts[pts.length - 1] ?? { x, y }
    for (let i = 1; i <= n; i++) pts.push({ x: from.x + ((x - from.x) * i) / n, y: from.y + ((y - from.y) * i) / n })
    pts.splice(0, pts.length - this.#most)
  }
  /** @param {import('./glow.d.ts').Glow} glow @param {number} r @param {RGB} c */
  draw(glow, r, c, a = 0.5) {
    const { pts } = this
    for (let i = 1; i < pts.length; i++) {
      const k = i / pts.length
      glow.strip(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y, r * k, c, a * k * k)
    }
  }
}

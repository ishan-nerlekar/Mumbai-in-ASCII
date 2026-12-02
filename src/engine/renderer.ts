// ASCII character-grid renderer (WebGL2). The scene is simulated on the CPU into a
// grid of cells (glyph + ink + background); the GPU draws every cell from a glyph
// atlas in a single call, so a dense full-screen grid costs the same as a sparse one.
import { buildScene, type Scene } from '../scene/geometry'
import { makeBuf, mixP, prepare, renderSeason, type Buf, type Prep } from '../scene/layers'
import { SEASONS } from '../scene/seasons'
import { advance, createRotation } from './rotation'

const FONT = `'SF Mono', ui-monospace, Menlo, 'DejaVu Sans Mono', Consolas, 'Liberation Mono', monospace`
const CELL_W = 4 // target CSS px per character: fine enough that the picture reads before the glyphs do
const MIN_COLS = 230
const MAX_COLS = 640
const FRAME_MS = 30 // ~30 fps is plenty for a character grid

/** EXPERIMENT (branch experiment/smooth-look). How the cell grid is put on screen:
 *  CRISP = the product as it is: hard glyphs, 30 fps.
 *  SOFT  = same glyphs, plus a blurred copy of the picture underneath, bloom on the
 *          highlights, colours eased from frame to frame, and the display's full frame rate.
 *  DOTS  = SOFT, but every cell becomes round dots whose size follows the glyph's weight. */
export const LOOKS = ['CRISP', 'SOFT', 'DOTS'] as const
const EASE_SEC = 0.07 // how quickly a cell's colour catches up with the simulation

const VERT = `#version 300 es
layout(location = 0) in vec2 p;
void main() { gl_Position = vec4(p, 0., 1.); }`

const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uFg, uBg, uAtlas;
uniform vec2 uGrid, uRes, uPad;
uniform int uLook;
uniform float uCov[96]; // how much ink each glyph carries, 0..1
out vec4 o;
void main() {
  vec2 c = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uRes * uGrid;
  ivec2 cell = min(ivec2(c), ivec2(uGrid) - 1);
  vec4 fg = texelFetch(uFg, cell, 0);
  vec3 bg = texelFetch(uBg, cell, 0).rgb;
  float code = max(0., floor(fg.a * 255. + .5) - 32.);
  vec2 g = vec2(mod(code, 16.), floor(code / 16.));
  float a = texture(uAtlas, (g + clamp(fract(c), uPad, 1. - uPad)) / vec2(16., 6.)).r;
  // phosphor bloom: every glyph leaks a little ink into its own cell and its neighbours'
  ivec2 hi = ivec2(uGrid) - 1;
  vec3 halo = texelFetch(uFg, clamp(cell + ivec2(1, 0), ivec2(0), hi), 0).rgb + texelFetch(uFg, clamp(cell - ivec2(1, 0), ivec2(0), hi), 0).rgb
            + texelFetch(uFg, clamp(cell + ivec2(0, 1), ivec2(0), hi), 0).rgb + texelFetch(uFg, clamp(cell - ivec2(0, 1), ivec2(0), hi), 0).rgb;
  vec3 col = mix(bg + fg.rgb * .05 + halo * .022, fg.rgb, a);
  if (uLook == 0) { o = vec4(col, 1.); return; }
  if (uLook == 2) {
    // dot matrix: two dots per cell vertically so they come out round; colour is interpolated
    // between rows, size follows the weight of the glyph the cell would have shown
    vec2 dg = uGrid * vec2(1., 2.);
    vec2 d = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uRes * dg;
    vec2 centre = (floor(d) + .5) / dg;
    vec3 ink = texture(uFg, centre).rgb;
    float cov = uCov[int(code)];
    float m = smoothstep(.2, -.2, length((fract(d) - .5) * 2.) - mix(.45, 1., sqrt(cov)));
    col = mix(texture(uBg, centre).rgb, ink * mix(.62, 1.02, cov), m);
  }
  // a soft copy of the picture laid under the marks fills the dark between them...
  vec2 uv = c / uGrid, px = 1. / uGrid;
  vec3 haze = texture(uFg, uv).rgb * .28;
  for (int k = 0; k < 8; k++) {
    float an = float(k) * .7854;
    haze += texture(uFg, uv + vec2(cos(an) * 2.2, sin(an) * 1.3) * px * (k % 2 == 0 ? 1. : 1.8)).rgb * .09;
  }
  col = 1. - (1. - col) * (1. - haze * .34);
  // ...and the brightest parts glow a little
  col += max(haze - .45, 0.) * .4;
  o = vec4(col, 1.);
}`

export class Engine {
  readonly rot = createRotation()
  reduced = false
  /** Index into LOOKS. */
  look = 2
  /** Called (at most once per step) when the season on screen changes. */
  onSeason?: (season: number) => void

  private gl: WebGL2RenderingContext
  private uni: Record<string, WebGLUniformLocation | null> = {}
  private tex: WebGLTexture[] = []
  private scene!: Scene
  private preps: Prep[] = []
  private bufs: Buf[] = []
  private mix!: Buf
  private disp!: Buf // what is on screen: eases towards the simulation in the soft looks
  private cols = 0
  private rows = 0
  private raf = 0
  private last = 0
  private t = 0
  private shown = -1
  private ro: ResizeObserver

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false })
    if (!gl) throw new Error('WebGL2 is not available in this browser')
    this.gl = gl
    const prog = gl.createProgram()!
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const sh = gl.createShader(type)!
      gl.shaderSource(sh, src)
      gl.compileShader(sh)
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader error')
      gl.attachShader(prog, sh)
    }
    gl.linkProgram(prog)
    gl.useProgram(prog)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW) // one big triangle
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    for (const name of ['uGrid', 'uRes', 'uPad', 'uLook', 'uCov']) this.uni[name] = gl.getUniformLocation(prog, name)
    ;['uFg', 'uBg', 'uAtlas'].forEach((name, unit) => {
      const tex = gl.createTexture()!
      gl.activeTexture(gl.TEXTURE0 + unit)
      gl.bindTexture(gl.TEXTURE_2D, tex)
      const filter = gl.LINEAR // cell textures are read exactly with texelFetch and smoothly for the haze
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.uniform1i(gl.getUniformLocation(prog, name), unit)
      this.tex.push(tex)
    })
    this.ro = new ResizeObserver(() => {
      this.resize()
      this.draw()
    })
    this.ro.observe(canvas)
  }

  start(): void {
    this.resize()
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.frame)
  }

  stop(): void {
    cancelAnimationFrame(this.raf)
    this.ro.disconnect()
  }

  private resize(): void {
    const { gl, canvas } = this
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    const W = Math.round(w * dpr)
    const H = Math.round(h * dpr)
    const cols = Math.max(MIN_COLS, Math.min(MAX_COLS, Math.round(w / CELL_W)))
    const cw = W / cols
    const rows = Math.max(60, Math.round(H / (cw * 1.8)))
    if (canvas.width === W && canvas.height === H && cols === this.cols && rows === this.rows) return
    canvas.width = W
    canvas.height = H
    gl.viewport(0, 0, W, H)

    // Glyph atlas: printable ASCII in a 16 x 6 sheet, each glyph sized to one cell.
    const gw = Math.ceil(cw)
    const gh = Math.ceil(H / rows)
    const atlas = document.createElement('canvas')
    atlas.width = gw * 16
    atlas.height = gh * 6
    const ctx = atlas.getContext('2d')!
    ctx.font = `600 100px ${FONT}`
    ctx.font = `600 ${(gw / (ctx.measureText('M').width / 100)).toFixed(2)}px ${FONT}`
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, atlas.width, atlas.height)
    ctx.fillStyle = '#fff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let i = 0; i < 95; i++) ctx.fillText(String.fromCharCode(32 + i), ((i % 16) + 0.5) * gw, (((i / 16) | 0) + 0.5) * gh)
    gl.activeTexture(gl.TEXTURE2)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas)
    gl.uniform2f(this.uni.uRes, W, H)
    gl.uniform2f(this.uni.uGrid, cols, rows)
    gl.uniform2f(this.uni.uPad, 0.5 / gw, 0.5 / gh)
    // ink coverage of each glyph, measured from the atlas, relative to the heaviest
    const ink = ctx.getImageData(0, 0, atlas.width, atlas.height).data
    const cov = new Float32Array(96)
    for (let i = 0; i < 95; i++) {
      let sum = 0
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) sum += ink[((((i / 16) | 0) * gh + y) * atlas.width + (i % 16) * gw + x) * 4]
      cov[i] = sum
    }
    const top = Math.max(...cov) || 1
    gl.uniform1fv(this.uni.uCov, cov.map((v) => v / top))

    if (cols !== this.cols || rows !== this.rows) {
      this.cols = cols
      this.rows = rows
      this.scene = buildScene(cols, rows)
      this.preps = SEASONS.map((s, i) => prepare(s, this.scene, i))
      this.bufs = [makeBuf(cols * rows), makeBuf(cols * rows)]
      this.mix = makeBuf(cols * rows)
      this.disp = makeBuf(cols * rows)
      for (const unit of [0, 1]) {
        gl.activeTexture(gl.TEXTURE0 + unit)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      }
    }
  }

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame)
    const ms = now - this.last
    if (ms < (this.reduced ? 120 : this.look ? 0 : FRAME_MS)) return // the soft looks run at the display's frame rate
    this.last = now
    // The seasonal phase follows real elapsed time, however late this frame is.
    advance(this.rot, ms / 1000)
    // Ambient motion just carries on from where it was.
    this.t += Math.min(ms / 1000, 0.25) * (this.reduced ? 0.15 : 1)
    this.draw(ms / 1000)
  }

  private draw(dt = 1): void {
    if (!this.cols) return
    const { gl } = this
    const pos = this.rot.pos
    const base = Math.floor(pos)
    const blend = pos - base
    const shown = Math.round(pos) % 4
    if (shown !== this.shown) {
      this.shown = shown
      this.onSeason?.(shown)
    }
    let out = this.bufs[0]
    renderSeason(this.preps[base % 4], this.t, out, this.reduced)
    if (blend > 0.001) {
      renderSeason(this.preps[(base + 1) % 4], this.t, this.bufs[1], this.reduced)
      this.morph(out, this.bufs[1], blend * blend * blend * (blend * (blend * 6 - 15) + 10))
      out = this.mix
    }
    if (this.look && !this.reduced) {
      // ease every cell's colours towards the simulation, so nothing pops from one cell to the next
      const k = 1 - Math.exp(-dt / EASE_SEC)
      const { disp } = this
      for (let i = 0, n = this.cols * this.rows; i < n; i++) {
        disp.fg[i] = (out.fg[i] & 0xff000000) | mixP(disp.fg[i], out.fg[i], k)
        disp.bg[i] = mixP(disp.bg[i], out.bg[i], k)
      }
      out = disp
    }
    gl.uniform1i(this.uni.uLook, this.look)
    gl.activeTexture(gl.TEXTURE0)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.cols, this.rows, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(out.fg.buffer))
    gl.activeTexture(gl.TEXTURE1)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.cols, this.rows, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(out.bg.buffer))
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  /** Phase season a into season b in place: no front, no wipe. Colours crossfade
   *  everywhere at once while each cell flips its glyph at its own random moment,
   *  so the scene is never obviously "changing" — it just ends up different. */
  private morph(a: Buf, b: Buf, e: number): void {
    const { mix } = this
    const seed = this.scene.seed
    const flip = e * 256
    for (let i = 0, n = this.cols * this.rows; i < n; i++) {
      const glyph = (this.reduced ? e > 0.5 : flip > seed[i]) ? b.fg[i] : a.fg[i]
      mix.fg[i] = (glyph & 0xff000000) | mixP(a.fg[i], b.fg[i], e)
      mix.bg[i] = mixP(a.bg[i], b.bg[i], e)
    }
  }
}

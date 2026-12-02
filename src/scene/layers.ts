// Motion layers. renderSeason() paints one season of the shared city into a cell
// buffer. Sky and sea are continuous shaded fields (flowing noise mapped onto a
// glyph ramp); the city, road and landmarks are crisp glyphs on top, with traffic,
// boats, fireworks and weather moving through them. Everything is a pure function
// of time `t`: nothing is allocated per frame and no layer can drift out of sync.
import { hash2, mulberry32, vnoise } from '../engine/rng'
import { BOAT_BOX, Mat, Reg, type Scene } from './geometry'
import type { Season } from './seasons'

/** One cell = fg word (glyph << 24 | b << 16 | g << 8 | r) + bg word (b << 16 | g << 8 | r).
 *  The byte order is exactly what the GPU cell textures expect. */
export interface Buf {
  fg: Uint32Array
  bg: Uint32Array
}
export const makeBuf = (n: number): Buf => ({ fg: new Uint32Array(n), bg: new Uint32Array(n) })

type RGB = [number, number, number]
const rgb = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const u8 = (v: number) => (v > 255 ? 255 : v < 0 ? 0 : v | 0)
const pk = (r: number, g: number, b: number) => (u8(b) << 16) | (u8(g) << 8) | u8(r)
const shade = (c: RGB, k: number) => pk(c[0] * k, c[1] * k, c[2] * k)
const blend = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
/** Blend two packed colours (low 24 bits). */
export function mixP(a: number, b: number, t: number): number {
  const a0 = a & 255, a1 = (a >> 8) & 255, a2 = (a >> 16) & 255
  return (a0 + ((b & 255) - a0) * t) | ((a1 + (((b >> 8) & 255) - a1) * t) << 8) | ((a2 + (((b >> 16) & 255) - a2) * t) << 16)
}
const codes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0))
const wrap = (v: number, m: number) => ((v % m) + m) % m

const SP = 32 << 24, HASH = 35 << 24, PCT = 37 << 24, QUOTE = 39 << 24, STAR = 42 << 24, PLUS = 43 << 24, DASH = 45 << 24
const DOT = 46 << 24, SLASH = 47 << 24, COLON = 58 << 24, EQ = 61 << 24, AT = 64 << 24, BSLASH = 92 << 24, PIPE = 124 << 24, TILDE = 126 << 24
const LOWER_O = 111 << 24, LOWER_V = 118 << 24
const WATER_RAMP = codes(' .,-~-~==+*#')
const DRIFT = codes("*'.`,")
// 4x4 ordered-dither thresholds: mixed with a little noise they give smooth, photographic tone steps
const BAYER = Float32Array.from([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], (v) => (v + 0.5) / 16 - 0.5)

const sprites = (art: string[][]) => art.map((a) => a.map(codes))
// moving craft: a ferry working the bay and a launch out at sea
const CRAFT = sprites([
  ['          _|_          ', '      ___|ooo|___      ', '   __|o o o o o o|__   ', ' _|o o o o o o o o o|_ ', ' \\___________________/ '],
  ['   _|o|_   ', ' \\_______/ '],
])
// boats at anchor, by size (0 far .. 3 near) then type: fishing boat, sail, launch, yacht
const BOATS = [
  sprites([['_o_'], ['-o-'], ['_o_'], ['.o.']]),
  sprites([['  _|_  ', '\\_o_o_/'], ['  |\\   ', '\\_|_\\_/'], [' _ooo_ ', '\\_____/'], ['   |   ', '\\__o__/']]),
  sprites([
    ['    _|>    ', ' __|[]|__  ', ' \\_o___o_/ '],
    ['    |\\     ', '    |_\\    ', ' \\__|____/ '],
    ['   _____   ', ' _|o o o|_ ', ' \\_______/ '],
    ['     |     ', '  __/|__   ', ' \\__o___/  '],
  ]),
  sprites([
    ['       |>        ', '      _|__       ', '     |o o|       ', '  ___|[][]|___   ', ' \\_____________/ '],
    ['        |\\       ', '        | \\      ', '        |__\\     ', '  ______|______  ', ' \\_____________/ '],
    ['      _____      ', '   __|o o o|__   ', '  |o o o o o o|  ', ' _|___________|_ ', ' \\_____________/ '],
    ['        |        ', '       /|        ', '    __/_|___     ', '  _|o o o o |__  ', ' \\_____________/ '],
  ]),
]
// vehicles at three scales, [seen from behind, seen from the front]. o = tail light, O = headlight, # = glass.
const CARS = [
  sprites([['o_o'], ['O_O']]),
  sprites([[' .-. ', '[o_o]'], [' .-. ', '(O_O)']]),
  sprites([[' .---. ', '/#####\\', '[o___o]'], [' .---. ', '/#####\\', '(O___O)']]),
]
const BUSES = [
  sprites([['o==o'], ['O==O']]),
  sprites([['.----.', '|####|', '[o__o]'], ['.----.', '|####|', '(O__O)']]),
  sprites([['.-------.', '|#######|', '|=======|', '[o_____o]'], ['.-------.', '|#######|', '|=======|', '(O_____O)']]),
]
// daytime paint: white, silver, dark, red, blue
const PAINT = [0xe8f0f4, 0xb4bcc0, 0x3c4044, 0x3c44d8, 0xc88440]

const LAMP: RGB = [255, 196, 110]
const BEACON: RGB = [255, 90, 72]
const DOME: RGB = [222, 88, 58]
const WHITE: RGB = [244, 244, 236]
const HEAD: RGB = [255, 246, 220]
const FLAG: RGB[] = [[255, 153, 51], [244, 244, 236], [19, 136, 8]]
// window lights are mostly amber, with some warm white, cool white and the odd neon
const LIT: RGB[] = [[255, 190, 104], [255, 190, 104], [255, 206, 128], [255, 172, 84], [255, 232, 190], [255, 232, 190], [214, 232, 255], [120, 226, 214]]
const BODY: RGB[] = [[255, 246, 220], [232, 222, 204], [206, 196, 188], [240, 206, 186], [196, 212, 224], [226, 206, 162]]
const SPARK: RGB[] = [[255, 214, 120], [255, 130, 170], [130, 240, 190], [255, 246, 226], [150, 190, 255]]

export interface Prep {
  s: Season
  sc: Scene
  index: number
  /** Sky ink per row (r, g, b). */
  skyRow: Float32Array
  /** Sea ink per row (r, g, b). */
  seaRow: Float32Array
  ramp: Uint8Array
  /** Per-cell colour and background of the static city under this season. */
  sfg: Uint32Array
  sbg: Uint32Array
  /** 1 where a static cell is not drawn this season (bare twigs). */
  hide: Uint8Array
  /** Lit windows that twinkle. */
  flick: Int32Array
  /** 0 = no star, else twinkle phase. */
  starMap: Uint8Array
  lanes: Float32Array
  drift: Float32Array
  /** Cells of open ground on the Gateway's quay. */
  plaza: Int32Array
  cPrev: Float32Array
  orbX: number
  orbY: number
  night: boolean
  cloudLit: RGB
  cloudDark: RGB
  glow: RGB
  orb: RGB
  glint: RGB
  bird: number
  boat: RGB
  rain: RGB
  driftC: RGB
  wall: RGB
  roadBg: number
}

export function prepare(s: Season, sc: Scene, index: number): Prep {
  const { cols, rows, hz } = sc
  const n = cols * rows
  const rnd = mulberry32(1000 + index * 7919)

  const sky = s.sky.map(rgb)
  const water = s.water.map(rgb)
  const skyRow = new Float32Array(rows * 3)
  const seaRow = new Float32Array(rows * 3)
  const grad = (h: number) => (h < 0.55 ? blend(sky[0], sky[1], h / 0.55) : blend(sky[1], sky[2], (h - 0.55) / 0.45))
  for (let y = 0; y < rows; y++) {
    skyRow.set(grad(Math.min(1, y / hz)), y * 3)
    // the sea mirrors the sky: horizon colour far away, zenith colour at your feet, tinted by the water
    if (y >= hz) seaRow.set(blend(grad(1 - sc.dRow[y] * 0.85), blend(water[0], water[1], sc.dRow[y]), 0.55), y * 3)
  }

  const horizon = sky[2]
  const night = s.lamp > 0.3
  const C = {
    wall: rgb(s.wall), win: rgb(s.win), gate: rgb(s.gate), palm: rgb(s.palm), leaf: rgb(s.leaf), tower: rgb(s.tower),
    cable: rgb(s.cable), deck: rgb(s.deck), shore: rgb(s.shore), shade: rgb(s.shade), boat: rgb(s.boat),
  }
  // atmospheric perspective: the further away, the more a surface takes on the horizon colour
  const haze = (c: RGB, depth: number, k: number) => shade(depth ? blend(c, horizon, depth * (night ? 0.08 : 0.22)) : c, k * (1 - depth * 0.14))
  const shadeBg = [0, 1, 2].map((d) => shade(blend(C.shade, horizon, d * 0.05), 1))
  const roadBg = night ? shade(blend(C.shade, LAMP, 0.1), 1) : shade(blend(C.shade, [70, 76, 82], 0.5), 1)
  const litN = s.litFrac * 256
  // every building has its own tone, its own share of lit windows and its own colour of light,
  // so neighbours read as separate volumes instead of one texture
  const tone = (id: number) => 0.8 + 0.34 * hash2(id, 1)
  const litShare = (id: number) => 0.25 + 1.5 * hash2(id, 2) ** 2
  const wallOf = (id: number): RGB => (night ? C.wall : blend(C.wall, BODY[id % BODY.length], 0.55))
  const sfg = new Uint32Array(n)
  const sbg = new Uint32Array(n)
  const hide = new Uint8Array(n)
  const flick: number[] = []
  for (let i = 0; i < n; i++) {
    const sd = sc.seed[i]
    const dp = sc.depth[i]
    const m = sc.mat[i]
    const id = sc.bid[i]
    if (sc.solid[i]) sbg[i] = shadeBg[dp]
    switch (m) {
      case Mat.Far: sfg[i] = haze(wallOf(id), 2, (night ? 0.6 : 0.8) * tone(id)); break
      case Mat.Wall: sfg[i] = haze(wallOf(id), dp, (night ? 0.62 : 0.95) * tone(id)); break // the lit edge
      case Mat.Side: sfg[i] = haze(wallOf(id), dp, (night ? 0.2 : 0.42) * tone(id)); break // the face in shadow
      case Mat.Win: {
        if (sd < litN * (dp === 2 ? Math.max(0.8, litShare(id)) * 1.2 : litShare(id))) { // towers on the horizon are never fully dark
          const c = (sd & 7) === 0 ? LIT[(sd >> 3) & 7] : LIT[(id * 5) & 7] // mostly the building's own colour of light
          sfg[i] = shade(c, 0.72 + (sd & 3) * 0.09)
          sbg[i] = shade(blend(C.shade, c, 0.14), 1)
          if (sd % 9 === 0) flick.push(i)
        } else sfg[i] = haze(blend(C.win, wallOf(id), 0.3), dp, ((night ? 0.3 : 0.72) + (sd & 3) * 0.05) * tone(id))
        break
      }
      case Mat.Roof:
        sfg[i] = night ? haze(C.wall, dp, 0.3 * tone(id)) : haze(id % 4 === 0 ? [206, 124, 92] : wallOf(id), dp, 0.8 * tone(id) + (sd & 3) * 0.03)
        break
      case Mat.Street:
        sfg[i] = night ? shade(LAMP, 0.55 + (sd & 3) * 0.12) : haze(C.wall, dp, 0.36)
        if (night && sc.ch[i] !== 32) sbg[i] = shade(blend(C.shade, LAMP, 0.1), 1)
        break
      case Mat.Tree: sfg[i] = haze(C.palm, dp, (night ? 0.4 : 0.72) + (sd & 3) * 0.07); break
      case Mat.Gate:
        sfg[i] = shade(C.gate, 1)
        if (night) sbg[i] = shade(blend(C.shade, C.gate, 0.1), 1)
        break
      case Mat.GateWin: sfg[i] = night ? shade(LIT[4], 1) : shade(C.gate, 0.72); break
      case Mat.GateSide: sfg[i] = shade(C.gate, 0.6); break
      case Mat.GateRoof: sfg[i] = shade(C.gate, night ? 0.4 : 0.55); break
      case Mat.GateDome: sfg[i] = night ? shade(C.gate, 0.5) : shade(blend(C.gate, [250, 244, 226], 0.6), 0.95); break // pale plaster by day
      case Mat.Dome: sfg[i] = shade(DOME, night ? 0.95 : 0.88); break
      case Mat.Palm: sfg[i] = shade(night ? blend(C.palm, C.shade, 0.5) : C.palm, 0.9); break
      case Mat.Tower: sfg[i] = shade(night ? blend(C.tower, LAMP, 0.55) : C.tower, 1); break
      case Mat.Cable: sfg[i] = shade(night ? blend(C.cable, LAMP, 0.6) : C.cable, 0.8); break
      case Mat.Deck: sfg[i] = shade(night ? LAMP : C.deck, 0.95); break
      case Mat.Shore: sfg[i] = shade(C.shore, night ? 0.5 : 0.85); break
      case Mat.Plaza:
        sfg[i] = shade(night ? blend(C.wall, LAMP, 0.7) : C.wall, night ? 0.42 : 0.5)
        if (night) sbg[i] = shade(blend(C.shade, LAMP, 0.07), 1)
        break
      case Mat.People: sfg[i] = night ? shade(LIT[sd & 7], 0.6) : shade(SPARK[sd % 5], 0.8); break
      case Mat.Lantern: sfg[i] = night ? shade(LAMP, 1) : shade(C.boat, 0.7); break
      case Mat.RoadFar:
        sfg[i] = night ? shade(blend(LAMP, HEAD, 0.45), 0.8 + (sd & 3) * 0.066) : haze(C.wall, 1, 0.45)
        sbg[i] = night ? shade(blend(C.shade, LAMP, 0.4), 1) : roadBg
        break
      case Mat.Road:
        sfg[i] = night ? shade(LAMP, 0.26 + (sd & 3) * 0.05) : shade(C.wall, 0.3) // lamp-lit asphalt
        sbg[i] = roadBg
        break
      case Mat.Curb:
        sfg[i] = night ? shade(LAMP, 0.72) : shade(C.wall, 0.95) // pale stone, lamp-lit after dark
        sbg[i] = night ? shade(blend(C.shade, LAMP, 0.16), 1) : roadBg
        break
      case Mat.Lane:
        sfg[i] = shade(C.wall, night ? 0.22 : 0.5)
        sbg[i] = roadBg
        break
      case Mat.Branch: sfg[i] = shade(blend([128, 92, 70], C.shade, night ? 0.45 : 0.15), 1); break
      case Mat.Leaf:
        if (sd / 255 > s.leafShow) hide[i] = 1
        else sfg[i] = shade((sd & 3) === 0 ? C.palm : C.leaf, 0.66 + (sd & 7) * 0.048) // blossom with green between
        break
    }
  }

  // at night the road glows warmest along its lamp-lined kerbs
  if (night) for (let k = 0; k < sc.roadIdx.length; k++) {
    const i = sc.roadIdx[k]
    if (sc.mat[i] === Mat.Road || sc.mat[i] === Mat.Lane) sbg[i] = shade(blend(C.shade, LAMP, 0.07 + 0.2 * sc.roadLat[k] ** 2), 1)
  }

  const starMap = new Uint8Array(n)
  for (let k = Math.round((s.stars * cols * hz) / 1000); k > 0; k--) starMap[((rnd() * hz * 0.95) | 0) * cols + ((rnd() * cols) | 0)] = 1 + rnd() * 254

  const lanes = new Float32Array(Math.round(cols * 1.5 * s.rain) * 4)
  for (let i = 0; i < lanes.length; i += 4) {
    lanes[i] = rnd() * (cols + rows)
    lanes[i + 1] = 22 + rnd() * 26
    lanes[i + 2] = rnd()
    lanes[i + 3] = rnd()
  }
  const drift = new Float32Array((s.drift?.n ?? 0) * 4)
  for (let i = 0; i < drift.length; i += 4) {
    drift[i] = rnd() * rnd() * cols * 0.5
    drift[i + 1] = rnd() * hz
    drift[i + 2] = rnd()
    drift[i + 3] = 0.6 + rnd() * 0.8
  }

  const plaza: number[] = []
  for (let i = 0; i < n; i++) if (sc.mat[i] === Mat.Plaza || sc.mat[i] === Mat.People) plaza.push(i)

  return {
    s, sc, index, skyRow, seaRow, sfg, sbg, hide, starMap, lanes, drift, night, roadBg,
    plaza: Int32Array.from(plaza),
    ramp: codes(s.ramp),
    flick: Int32Array.from(flick),
    cPrev: new Float32Array(cols),
    orbX: s.orb ? Math.round(cols * s.orb.x) : 0,
    orbY: s.orb ? (s.orb.kind === 'lowsun' ? hz - 1 : Math.round(hz * s.orb.y)) : 0,
    cloudLit: rgb(s.cloud.lit),
    cloudDark: rgb(s.cloud.dark),
    glow: rgb(s.orb?.glowCol ?? '#000000'),
    orb: rgb(s.orb?.col ?? '#000000'),
    glint: rgb(s.glint?.col ?? '#000000'),
    wall: C.wall,
    bird: shade(rgb(s.birdCol), 0.9),
    boat: C.boat,
    rain: rgb(s.rainCol),
    driftC: rgb(s.drift?.col ?? '#000000'),
  }
}

/** Paint one season at ambient time `t` (seconds). `calm` = reduced motion: no lightning or fireworks. */
export function renderSeason(p: Prep, t: number, o: Buf, calm: boolean): void {
  const { s, sc } = p
  const { cols, rows, hz, seed } = sc
  const ramp = p.ramp
  const rn = ramp.length

  // --- lightning: rare (about one strike every 15 s), brief, never a strobe ---
  let flash = 0
  let boltX = 0
  let epoch = 0
  let boltT = 9
  if (s.lightning && !calm) {
    epoch = Math.floor(t / 6.5)
    boltT = t - epoch * 6.5 - (1 + hash2(epoch, 77) * 3.5)
    if (hash2(epoch, 911) < 0.45 && boltT >= 0 && boltT < 0.42) {
      flash = boltT < 0.07 ? 1 : boltT < 0.13 ? 0.2 : boltT < 0.22 ? 0.75 : 0.3 * (1 - (boltT - 0.22) / 0.2)
      boltX = Math.round(cols * (0.45 + 0.5 * hash2(epoch, 5)))
    }
  }

  // --- sky: a continuous field. Domain-warped noise drifts and boils into clouds, lit
  //     from above, with the sun / moon glowing through and the city's own light dome
  //     at the horizon; every cell gets a glyph whose weight follows the brightness. ---
  const cl = s.cloud
  const tt = t * cl.speed
  const cover = cl.cover + cl.gather * Math.sin(t * 0.07 + p.index * 2)
  const invSoft = 1 / cl.soft
  const lit = p.cloudLit, dark = p.cloudDark, glow = p.glow
  const orb = s.orb
  const ox = p.orbX, oy = p.orbY
  const invR2 = orb ? 1 / (orb.r * orb.r) : 0
  const cPrev = p.cPrev.fill(0)
  for (let y = 0; y < hz; y++) {
    const h = y / hz
    const r0 = p.skyRow[y * 3], g0 = p.skyRow[y * 3 + 1], b0 = p.skyRow[y * 3 + 2]
    const clear = s.skyLum[0] + (s.skyLum[1] - s.skyLum[0]) * h * Math.sqrt(h)
    const low = h > 0.8 ? 1 - (h - 0.8) / 0.35 : 1 // cloud thins towards the horizon
    const dome = hz - y < 9 ? s.lamp * 0.3 * (1 - (hz - y) / 9) ** 2 : 0
    const ny = y * cl.sy
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x
      const nx = x * cl.sx
      const wq = vnoise(nx * 0.45 - tt * 0.3 + 31.4, ny * 0.45 + 12.7)
      const q =
        0.5 * vnoise(nx + tt + wq * 1.6, ny + wq * 0.9) +
        0.3 * vnoise(nx * 2.1 + tt * 1.5 + 9.1, ny * 2.1 - tt * 0.2 + 4.3) +
        0.2 * vnoise(nx * 4.3 + tt * 2.2, ny * 4.3 + tt * 0.3 + 17)
      let c = (q - cover) * invSoft
      c = c <= 0 ? 0 : c >= 1 ? low : c * c * (3 - 2 * c) * low
      let light = 0.5 + (c - cPrev[x]) * 3 // brighter where the cloud above is thinner
      light = light < 0 ? 0 : light > 1 ? 1 : light
      cPrev[x] = c
      let L = clear * (1 - c) + (cl.lum[0] + (cl.lum[1] - cl.lum[0]) * light) * c
      let r = r0 + (dark[0] + (lit[0] - dark[0]) * light - r0) * c
      let g = g0 + (dark[1] + (lit[1] - dark[1]) * light - g0) * c
      let b = b0 + (dark[2] + (lit[2] - dark[2]) * light - b0) * c

      if (orb) {
        const dx = (x - ox) * 0.55
        const dy = y - oy
        const d2 = (dx * dx + dy * dy) * invR2
        if (d2 < 1 && !(orb.kind === 'lowsun' && c > 0.85)) {
          // the disc itself
          let k = 1
          let glyph = d2 < 0.6 ? AT : HASH
          if (orb.kind === 'lowsun') {
            k = y & 1 ? 1 : 0.8 // slatted like a sun sinking through haze
            glyph = y & 1 ? HASH : EQ
          } else if (orb.kind === 'moon') {
            const cr = vnoise(x * 0.5 + 9, y * 0.9 + 3)
            k = 0.7 + 0.3 * cr
            glyph = cr > 0.62 ? AT : cr > 0.36 ? HASH : PCT
          }
          if (d2 > 0.82) glyph = orb.kind === 'lowsun' ? EQ : STAR
          o.fg[i] = glyph | pk(p.orb[0] * k, p.orb[1] * k, p.orb[2] * k)
          o.bg[i] = pk(p.orb[0] * 0.24, p.orb[1] * 0.24, p.orb[2] * 0.24)
          continue
        }
        let gl = orb.glow / (1 + d2 * orb.fall)
        if (orb.kind === 'sun' && d2 < 14 && Math.cos(Math.atan2(dy, dx) * 12 + t * 0.3) > 0.62) gl += 0.5 * (1 - d2 / 14) // slow-turning rays
        gl *= 1 - 0.4 * c
        L += gl
        const m = gl > 0.9 ? 0.9 : gl
        r += (glow[0] - r) * m
        g += (glow[1] - g) * m
        b += (glow[2] - b) * m
      }
      if (dome) {
        // the glow a lit city throws up into the haze
        const dm = dome * (x < cols * 0.72 ? 1 : 0.45) * (1 + 0.5 * c)
        L += dm
        r += (LAMP[0] - r) * dm * 1.4
        g += (LAMP[1] - g) * dm * 1.4
        b += (LAMP[2] - b) * dm * 1.4
      }
      if (flash) {
        const dxb = (x - boltX) / (cols * 0.3)
        const f = flash * (0.2 + c) * (0.35 + 0.65 * Math.exp(-dxb * dxb))
        L += f
        const m = f > 1 ? 1 : f
        r += (225 - r) * m
        g += (238 - g) * m
        b += (255 - b) * m
      }
      if (L > 1) L = 1
      const li = L * rn + BAYER[(x & 3) | ((y & 3) << 2)] * 0.55 + (seed[i] / 255 - 0.5) * 0.4
      let glyph = ramp[li <= 0 ? 0 : li >= rn - 1 ? rn - 1 : li | 0] << 24
      let k = 0.5 + 0.5 * L
      if (p.starMap[i] && c < 0.12 && L < 0.34) {
        const ph = p.starMap[i] / 255
        const tw = Math.sin(t * (0.6 + ph * 1.8) + ph * 40)
        glyph = tw > 0.75 ? (ph > 0.5 ? PLUS : STAR) : DOT
        k = 0.5 + 0.25 * tw + ph * 0.25
        r = 215
        g = 228
        b = 245
      }
      o.fg[i] = glyph | pk(r * k, g * k, b * k)
      const kb = s.bleed * (0.3 + 0.7 * L)
      o.bg[i] = pk(r * kb + 3, g * kb + 4, b * kb + 6)
    }
  }

  // the bolt itself, with one fork
  if (flash && boltT < 0.26) {
    let x = boltX
    let fx = -1
    const y0 = Math.round(hz * 0.2)
    const len = Math.round(hz * (0.5 + 0.28 * hash2(epoch, 6)))
    for (let y = y0; y < y0 + len; y++) {
      const hsh = hash2(epoch * 31 + y, 3)
      if (hsh < 0.36) x--
      if (x < 1 || x >= cols - 1) break
      o.fg[y * cols + x] = (hsh < 0.36 ? SLASH : hsh < 0.62 ? PIPE : BSLASH) | 0xffffff
      if (hsh >= 0.62) x++
      if (y === y0 + (len >> 1)) fx = x
      if (fx > 0 && y > y0 + (len >> 1) && y < y0 + (len >> 1) + 6 && fx < cols - 2) o.fg[y * cols + ++fx] = BSLASH | 0xc8dcff
    }
  }

  // --- birds: a loose V crossing the sky now and then ---
  if (s.birds) {
    const dir = p.index & 1 ? -1 : 1
    const fx = wrap(p.index * 0.37 * cols + t * 7 * dir, cols * 2.2) - cols * 0.25
    const fy = hz * (0.45 + 0.15 * Math.sin(t * 0.07 + p.index))
    for (let j = 0; j < s.birds; j++) {
      const rank = (j + 1) >> 1
      const x = Math.floor(fx - dir * rank * 4)
      const y = Math.round(fy + (j & 1 ? rank : -rank) * 0.9 + Math.sin(t * 0.9 + j * 2) * 0.6)
      if (x < 1 || x >= cols - 1 || y < 1 || y >= hz) continue
      const beat = Math.floor(t * 3.5 + j * 1.7) & 3
      const wing = beat === 0 ? QUOTE : beat === 2 ? DOT : DASH
      const i = y * cols + x
      o.fg[i - 1] = o.fg[i + 1] = wing | p.bird
      o.fg[i] = LOWER_V | p.bird
    }
  }
  // --- an airliner on approach, navigation lights blinking ---
  if (p.night) {
    const x = Math.floor(wrap(t * 2.2 + p.index * 70, cols * 1.9)) - 8
    const y = Math.round(hz * 0.3 - x * 0.02)
    if (x > 1 && x < cols - 6 && y > 0) {
      const i = y * cols + x
      const blink = (t * 1.3) % 1 < 0.25
      o.fg[i] = DASH | 0x8c8478
      o.fg[i + 1] = EQ | 0xc8c0b4
      o.fg[i + 2] = EQ | 0xe6dcd0
      o.fg[i + 3] = (blink ? STAR : DOT) | (blink ? 0x5a5aff : 0xf0f0ff)
    }
  }

  // --- sea: interfering swells mapped onto a glyph ramp. It mirrors the sky, stretches
  //     every lamp above it into a streak, and carries the sun / moon as a glittering path. ---
  const gl = s.glint
  const tick = Math.floor(t * 9) * 31
  for (let y = hz; y < rows; y++) {
    const d = sc.dRow[y]
    const f = 0.5 / (0.14 + d * 1.5) // swells lengthen towards the viewer
    const ph1 = t * s.wave * 1.3 + y * 1.7
    const ph2 = -t * s.wave * 0.8 + y * 0.9 + 2
    const wob = Math.sin(t * 1.4 + y * 1.3) * (0.3 + 1.5 * d)
    const r0 = p.seaRow[y * 3], g0 = p.seaRow[y * 3 + 1], b0 = p.seaRow[y * 3 + 2]
    const fade = 0.8 + 0.2 * d
    const nyw = y * 0.7 - t * s.wave * 0.15
    const gw = gl ? 1 / (gl.w * (0.3 + 2.6 * d)) : 0
    const row = y * cols
    for (let x = 0; x < cols; x++) {
      const i = row + x
      if (sc.reg[i] !== Reg.Water || sc.mat[i]) continue
      let w = 0.5 + 0.22 * Math.sin(x * f + ph1) + 0.13 * Math.sin(x * f * 0.37 + ph2) + (vnoise(x * f * 0.6 + t * s.wave * 0.25, nyw) - 0.5) * (0.5 + s.turb)
      w = w < 0 ? 0 : w > 1 ? 1 : w
      let L = s.waterLum * (0.3 + 0.7 * w) * fade
      let r = r0, g = g0, b = b0
      if (s.lamp > 0) {
        let rx = x + Math.round(wob + Math.sin(x * 0.21 + t * 1.1 + y) * 0.8)
        rx = rx < 0 ? 0 : rx >= cols ? cols - 1 : rx
        const a = sc.glow[row + rx] * s.lamp * (0.45 + 0.55 * w)
        if (a > 0.05) {
          if (a > L) L = a
          const m = a * 1.6 > 1 ? 1 : a * 1.6
          r += (LAMP[0] - r) * m
          g += (LAMP[1] - g) * m
          b += (LAMP[2] - b) * m
        }
      }
      if (gl) {
        const gd = (x - ox + wob * 1.5) * gw
        if (gd > -2.4 && gd < 2.4) {
          const k = Math.exp(-gd * gd) * (0.2 + 0.8 * w * w) * gl.k
          L += k
          const m = k * 1.4 > 1 ? 1 : k * 1.4
          r += (p.glint[0] - r) * m
          g += (p.glint[1] - g) * m
          b += (p.glint[2] - b) * m
        }
      }
      if (flash) L += flash * 0.3 * w
      if (s.rain && hash2(x * 7 + tick, y) < 0.012) L = 1 // raindrop rings
      if (L > 1) L = 1
      const li = L * 12 + BAYER[(x & 3) | ((y & 3) << 2)] * 0.55 + (seed[i] / 255 - 0.5) * 0.4
      const k = 0.5 + 0.5 * L
      o.fg[i] = (WATER_RAMP[li <= 0 ? 0 : li >= 11 ? 11 : li | 0] << 24) | pk(r * k, g * k, b * k)
      const kb = s.bleed * 0.75 * (0.3 + 0.7 * L)
      o.bg[i] = pk(r * kb + 3, g * kb + 4, b * kb + 6)
    }
  }

  // --- the city: same cells every season, only the colours differ ---
  const fog = s.fog
  for (let i = 0; i < cols * rows; i++) {
    const m = sc.mat[i]
    if (!m) {
      if (sc.solid[i] || sc.reg[i] === Reg.City) {
        o.bg[i] = p.sbg[i] || 0x0a0806
        o.fg[i] = SP | o.bg[i]
      }
      continue
    }
    if (p.hide[i]) continue
    if (fog && sc.depth[i] === 2 && i < hz * cols) {
      // low cloud swallowing the tops of the far towers
      const y = (i / cols) | 0
      const k = fog * (1.25 - y / hz) * (0.5 + vnoise((i % cols) * 0.06 + t * 0.12, y * 0.25))
      if (k > 0.8) continue
      o.fg[i] = (sc.ch[i] << 24) | mixP(p.sfg[i], o.fg[i], k > 0 ? k : 0)
      continue
    }
    if (p.sbg[i]) o.bg[i] = p.sbg[i]
    // a faint veil behind fine line work keeps it legible against a bright sky
    else if (m === Mat.Cable || m === Mat.Leaf || m === Mat.Branch) o.bg[i] = mixP(o.bg[i], 0x0a0806, 0.5)
    o.fg[i] = sc.ch[i] === 32 ? SP | o.bg[i] : (sc.ch[i] << 24) | p.sfg[i] // blank cells carry no ink, so they don't bloom
  }
  // lit windows twinkle, each on its own clock
  for (let k = 0; k < p.flick.length; k++) {
    const i = p.flick[k], sd = seed[i]
    if (hash2(i, Math.floor(t / (2 + (sd % 7)) + sd)) < 0.35) o.fg[i] = (o.fg[i] & 0xff000000) | mixP(p.sfg[i], 0, 0.7)
  }
  // lamps and beacons come up as the scene gets darker
  if (s.lamp > 0.05)
    for (const l of sc.lights) {
      if (l.kind === 4) continue
      const i = l.y * cols + l.x
      if (l.kind === 2) o.fg[i] = STAR | shade(BEACON, (t * 0.7 + l.x * 0.13) % 1 < 0.55 ? 1 : 0.35)
      else {
        o.fg[i] = (l.kind === 1 ? DOT : STAR) | shade(LAMP, s.lamp * (0.85 + 0.15 * Math.sin(t * 2 + l.x)))
        o.bg[i] = shade(LAMP, 0.26 * s.lamp)
        // a small halo, so the kerb lamps read as a string of lights
        if (l.kind === 0 && l.x > 0 && l.x < cols - 1) o.bg[i - 1] = o.bg[i + 1] = mixP(o.bg[i - 1], shade(LAMP, 1), 0.16 * s.lamp)
      }
    }

  // --- Marine Drive traffic: drawn vehicles that shrink with distance. Tail lights go away up the
  //     left lanes, headlights come down the right; far off it all merges into a thread of light. ---
  {
    const { x: px, y: py, hw: phw, s: ps } = sc.path
    const total = ps[ps.length - 1]
    const slots = Math.floor(total * 2.2)
    const busy = p.night ? 0.66 : 0.5
    const body = p.night ? shade(p.wall, 0.4) : 0
    for (let lane = 0; lane < 4; lane++) {
      const away = lane < 2
      const lat = [-0.66, -0.3, 0.3, 0.66][lane]
      const v = (s.rain ? 0.2 : 0.34) * (lane === 1 || lane === 2 ? 1.25 : 1) * t
      for (let q = 0; q < slots; q++) {
        const kind = hash2(q, lane * 17 + 3)
        if (kind > busy) continue
        const ws = wrap((q + 0.6 * hash2(q, lane + 50)) / 2.2 + (away ? v : -v), total)
        let lo = 0, hi = ps.length - 1
        while (lo < hi) {
          const mid = (lo + hi) >> 1
          if (ps[mid] < ws) lo = mid + 1
          else hi = mid
        }
        const hw = phw[lo]
        if (hw < 2 || lo < 2 || lo > ps.length - 3) continue
        const tx = px[lo + 2] - px[lo - 2], ty = (py[lo + 2] - py[lo - 2]) * 1.8
        const len = Math.hypot(tx, ty) || 1
        const cx = px[lo] + (lat * hw * -ty) / len
        const cy = py[lo] + (lat * hw * tx) / len / 1.8
        const scale = hw >= 17 ? 2 : hw >= 8 ? 1 : 0
        const bus = kind < 0.07
        const art = (bus ? BUSES : CARS)[scale][away ? 0 : 1]
        const w = art[0].length
        const x0 = Math.round(cx - w / 2), y0 = Math.round(cy) - art.length + 1
        const paint = p.night ? body : bus ? 0x3c44d8 : kind < 0.2 ? 0x28c8f0 : PAINT[(kind * 97) % 5 | 0] // red bus, yellow-top taxi, the rest
        for (let r = 0; r < art.length; r++)
          for (let k = 0; k < w; k++) {
            const c = art[r][k]
            const x = x0 + k
            const i = (y0 + r) * cols + x
            if (c === 32 || x < 0 || x >= cols || y0 + r >= rows || sc.reg[i] !== Reg.Road) continue
            if (c === 111) {
              o.fg[i] = LOWER_O | shade(BEACON, p.night ? 1 : 0.7)
              if (p.night) o.bg[i] = 0x141440
            } else if (c === 79) {
              o.fg[i] = (79 << 24) | shade(HEAD, p.night ? 1 : 0.85)
              if (p.night) o.bg[i] = 0x38506a
              // headlight beam on the road ahead
              for (let b = 1; b <= scale + 1 && p.night; b++) {
                const j = i + b * cols
                if (y0 + r + b < rows && sc.mat[j] === Mat.Road) o.fg[j] = (b === 1 ? COLON : DOT) | shade(HEAD, 0.75 - b * 0.18)
              }
            } else {
              o.fg[i] = (c << 24) | (c === 35 ? (p.night ? 0x4a3c30 : 0x5a4838) : paint)
              o.bg[i] = p.night ? 0x0c0a08 : mixP(paint, 0, 0.72)
            }
          }
      }
    }
    // far off the road is a single thread of light that shimmers as traffic passes
    if (p.night)
      for (let k = 0; k < sc.roadIdx.length; k++) {
        const i = sc.roadIdx[k]
        if (sc.mat[i] === Mat.RoadFar) o.fg[i] = (o.fg[i] & 0xff000000) | shade(LAMP, 0.6 + 0.4 * hash2(Math.floor(sc.roadS[k] * 6 - t * 2.5), 9))
      }
  }

  // --- boats at anchor, riding the swell: hulls, masts, cabins, lanterns lit at night ---
  for (const b of sc.boats) {
    const art = BOATS[b.size][b.type]
    const bob = b.size >= 2 ? Math.round(Math.sin(t * 0.7 + b.ph) * 0.55) : 0
    const top = b.y - art.length + 1 + bob
    for (let r = 0; r < art.length; r++)
      for (let k = 0; k < art[r].length; k++) {
        const c = art[r][k]
        const i = (top + r) * cols + b.x + k
        if (c === 32 || top + r >= rows || sc.reg[i] !== Reg.Water) continue
        const lamp = c === 111
        const flag = c === 62
        o.fg[i] = (c << 24) | (lamp ? (p.night ? shade(LAMP, 1) : shade(p.boat, 0.6)) : flag ? shade(BEACON, 0.9) : shade(p.boat, p.night ? 0.62 : 0.95))
        o.bg[i] = lamp && p.night ? 0x14283c : 0x0a0806
      }
    // a little wash at the waterline
    if (b.size >= 2)
      for (const k of [-1, BOAT_BOX[b.size][0]]) {
        const i = b.y * cols + b.x + k
        if (b.x + k >= 0 && b.x + k < cols && sc.reg[i] === Reg.Water && Math.sin(t * 1.3 + b.ph + k) > 0) o.fg[i] = TILDE | shade(p.boat, 0.5)
      }
  }

  // --- a ferry working across the bay, and a launch out at sea ---
  for (let b = 0; b < 2; b++) {
    const art = CRAFT[b]
    const len = art[0].length
    const span = cols * (b ? 0.26 : 0.24)
    const u = wrap(t * (b ? 2.4 : 1.3) + p.index * 37 + b * 90, span * 2)
    const dir = u < span ? 1 : -1
    const bx = Math.round(cols * (b ? 0.7 : 0.3) + (u < span ? u : 2 * span - u))
    const by = Math.round(rows * (b ? 0.62 : 0.76))
    for (let r = 0; r < art.length; r++)
      for (let q = 0; q < len; q++) {
        const i = (by - art.length + 1 + r) * cols + bx + q
        if (art[r][q] === 32 || bx + q < 0 || bx + q >= cols || sc.reg[i] !== Reg.Water || sc.mat[i]) continue
        const win = art[r][q] === 111
        o.fg[i] = (art[r][q] << 24) | (win ? (p.night ? shade(LAMP, 1) : shade(p.boat, 0.6)) : shade(p.boat, 0.95))
        o.bg[i] = 0x0a0806
      }
    for (let k = 1; k < 16; k++) {
      const x = dir > 0 ? bx + 1 - k : bx + len - 2 + k
      const i = by * cols + x
      if (x < 0 || x >= cols || sc.reg[i] !== Reg.Water || sc.mat[i] || hash2(k + Math.floor(t * 5), 77 + b) > 0.85 - k * 0.045) continue
      o.fg[i] = (k < 5 ? TILDE : DASH) | shade(p.boat, Math.max(0.3, 0.85 - k * 0.04))
    }
  }

  // --- monsoon swell breaking over the sea wall along Marine Drive ---
  if (s.spray && sc.spray.length)
    for (let k = 0; k < 9; k++) {
      const ep = Math.floor(t / 1.7 + k * 0.37)
      const age = (t / 1.7 + k * 0.37 - ep) * 1.7
      if (hash2(ep, k + 40) > s.spray * 0.8 || age > 1.1) continue
      const at = sc.spray[(hash2(ep, k) * sc.spray.length) | 0]
      const x0 = at % cols, y0 = (at / cols) | 0
      const size = 2 + sc.dRow[y0] * 9
      const rise = Math.sin((age / 1.1) * Math.PI)
      for (let j = 0; j < size * 5; j++) {
        const hx = hash2(j, ep * 7 + k), hy = hash2(j + 99, ep * 7 + k)
        const x = Math.round(x0 + 1 + (hx - 0.3) * size * 1.6)
        const y = Math.round(y0 - hy * size * rise)
        if (x < 0 || x >= cols || y < hz || y >= rows) continue
        o.fg[y * cols + x] = (hy > 0.7 ? DOT : hy > 0.35 ? QUOTE : COLON) | shade(WHITE, (0.5 + 0.5 * hx) * (1.15 - age))
      }
    }

  // --- the tricolour over the Gateway: a wave runs out along it from the pole, lifting and dropping
  //     the cloth more towards the free end, and each fold catches the light as it passes ---
  for (let c = 0; c < sc.flag.w; c++) {
    const ph = c * 0.8 - t * 5.5 // one long fold across the flag at a time
    const lift = Math.round(Math.sin(ph) * Math.min(1, c / 3))
    const light = (p.night ? 0.7 : 1) * (0.84 + 0.2 * Math.cos(ph))
    for (let row = 0; row < 3; row++) {
      const i = (sc.flag.y + row + lift) * cols + sc.flag.x + c
      const wheel = row === 1 && c === sc.flag.w >> 1
      o.fg[i] = wheel ? LOWER_O | shade([20, 40, 150], light) : (Math.cos(ph) > 0.3 ? EQ : TILDE) | shade(FLAG[row], light)
      o.bg[i] = shade(FLAG[row], light * (wheel ? 0.9 : 0.6))
    }
  }

  // --- the promenade in front of the Taj: cars run along the sea wall, round the corner and up the
  //     street inland, and others come back down the other lane ---
  const pr = sc.prom, lead1 = pr.x1 + 3, street = pr.sx.length
  for (let k = 0; k < 12; k++) {
    const out = k & 1, rad = out ? 4.7 : 2.9, arc = (rad * Math.PI) / 2 // the outer lane goes out, the inner comes back
    const run = lead1 + arc + street * 1.8 // the whole way, in columns
    const at = wrap(t * (5 + 3 * hash2(k, 5)) + hash2(k, 6) * run, run)
    for (const lead of [0, 1]) {
      let d = out ? at : run - at // distance from the left edge of the screen
      if (!lead) d += (out ? -1 : 1) * (d < lead1 ? 1 : 1.8) // the tail lights follow a car's length behind
      let x: number, y: number
      if (d < lead1) (x = d - 3), (y = pr.y + out)
      else if (d < lead1 + arc) (x = pr.x1 + rad * Math.sin((d - lead1) / rad)), (y = pr.y - 1.6 + (rad * Math.cos((d - lead1) / rad)) / 1.8)
      else {
        const v = Math.min(street - 1, Math.floor((d - lead1 - arc) / 1.8))
        x = pr.sx[v] + (out ? pr.sw[v] - 1 : pr.sw[v] > 2 ? 1 : 0)
        y = pr.y - 2 - v
      }
      const i = Math.round(y) * cols + Math.round(x)
      if (x < 0 || sc.mat[i] !== Mat.Road) continue
      o.fg[i] = p.night ? LOWER_O | shade(lead ? HEAD : BEACON, 0.95) : HASH | shade(SPARK[k % 5], 0.9) // lights after dark, paintwork by day
    }
  }

  // --- life on the Gateway's quay: people strolling about, a camera flash now and then, and by day
  //     the pigeons that lift off the plaza, wheel round and settle again ---
  const pz = p.plaza
  if (pz.length) {
    for (let k = 0, nk = Math.min(140, pz.length >> 4); k < nk; k++) {
      const home = pz[(hash2(k, 7) * pz.length) | 0]
      const reach = 3 + hash2(k, 8) * 9 // columns each one wanders either way, at a walking pace
      const x = (home % cols) + Math.round(reach * Math.sin((t * 1.4) / reach + k * 2.4))
      if (x < 0 || x >= cols) continue
      const ground = (i: number) => sc.mat[i] === Mat.Plaza || sc.mat[i] === Mat.People
      let i = (((home / cols) | 0) + Math.round(1.6 * Math.sin(t * 0.21 + k * 1.3))) * cols + x
      if (!ground(i)) i = ((home / cols) | 0) * cols + x // on a narrow strip, keep to its own row
      if (ground(i)) o.fg[i] = (105 << 24) | (p.night ? shade(LIT[k & 7], 0.75) : shade(SPARK[k % 5], 0.95)) // 'i'
    }
    if (!calm)
      for (let k = 0; k < 3; k++) {
        const u = t / 0.9 + k * 0.37, ep = Math.floor(u)
        if (hash2(ep, k + 80) > 0.16 || u - ep > 0.17) continue // one every couple of seconds, lasting an instant
        const i = pz[(hash2(ep, k + 81) * pz.length) | 0]
        o.fg[i] = STAR | shade(WHITE, 1)
        for (const j of [i - 1, i + 1, i - cols]) if (j >= 0) o.fg[j] = (o.fg[j] & 0xff000000) | shade(WHITE, 0.85)
      }
    const lift = ((t / 17) % 1) / 0.45 // the flock is in the air for under half of every 17 s
    if (!p.night && lift < 1) {
      const a = pz[pz.length >> 1], R = cols * 0.045 * Math.sin(Math.PI * lift)
      for (let j = 0; j < 11; j++) {
        const ang = t * 1.1 + j * 0.33
        const x = Math.round((a % cols) + Math.cos(ang) * R * (1.7 + 0.25 * Math.sin(j * 2.1)))
        const y = Math.round(((a / cols) | 0) - R * 0.55 + Math.sin(ang) * R * 0.4 + Math.sin(j * 1.7))
        if (x >= 0 && x < cols && y >= 0 && y < rows) o.fg[y * cols + x] = ((Math.floor(t * 7 + j) & 1 ? LOWER_V : DASH) & 0xff000000) | p.bird
      }
    }
  }

  // --- fireworks over the bay: Diwali in autumn, the odd burst in winter ---
  if (s.fireworks && !calm)
    for (let k = 0; k < 3; k++) {
      const period = 2.6
      const ep = Math.floor(t / period + k * 0.41)
      const age = (t / period + k * 0.41 - ep) * period
      if (hash2(ep, k + 60) > s.fireworks * 0.85 || age > 1.9) continue
      const cx = cols * (0.72 + 0.22 * hash2(ep, k + 1))
      const cy = hz + 2 + hash2(ep, k + 2) * (rows - hz) * 0.14
      const col = SPARK[(hash2(ep, k + 3) * 5) | 0]
      const R = (2.5 + 3 * hash2(ep, k + 4)) * Math.max(0.7, rows / 88)
      const grow = 1 - (1 - Math.min(1, age / 0.9)) ** 3
      const fade = age < 0.9 ? 1 : Math.max(0, 1 - (age - 0.9))
      for (let j = 0; j < 18; j++) {
        const a = (j / 18) * Math.PI * 2 + ep
        for (const q of [1, 0.66, 0.33]) {
          const x = Math.round(cx + Math.cos(a) * R * grow * q * 1.8)
          const y = Math.round(cy + Math.sin(a) * R * grow * q + age * age * 0.9)
          if (x < 0 || x >= cols || y < 0 || y >= rows || sc.solid[y * cols + x]) continue
          o.fg[y * cols + x] = (q === 1 ? STAR : q > 0.5 ? PLUS : DOT) | shade(col, fade * (0.5 + 0.5 * q))
        }
      }
      // and its glow on the water below
      for (let j = 0; j < 14 * fade; j++) {
        const x = Math.round(cx + (hash2(j, ep) - 0.5) * R * 3)
        const y = Math.round(cy + R + 2 + hash2(j + 50, ep) * 6)
        const i = y * cols + x
        if (x >= 0 && x < cols && y < rows && sc.reg[i] === Reg.Water && !sc.mat[i]) o.fg[i] = (o.fg[i] & 0xff000000) | shade(col, 0.75 * fade)
      }
    }

  // --- petals / leaves drifting off the bough ---
  if (s.drift) {
    const W = cols * 0.5
    for (let k = 0; k < p.drift.length; k += 4) {
      const ph = p.drift[k + 2], sp = p.drift[k + 3]
      const x = wrap(p.drift[k] + t * s.drift.vx * sp + Math.sin(t * 0.8 + ph * 20) * 3, W)
      const y = wrap(p.drift[k + 1] + t * s.drift.vy * sp, hz + 6)
      const i = (y | 0) * cols + (x | 0)
      if (sc.solid[i]) continue
      o.fg[i] = (DRIFT[Math.floor(t * 1.5 * sp + ph * 9) % 5] << 24) | shade(p.driftC, (1 - x / W) * (0.6 + 0.4 * ph))
    }
  }

  // --- rain: diagonal streaks in lanes with their own speed and length, arriving in sheets ---
  for (let l = 0; l < p.lanes.length; l += 4) {
    if (p.lanes[l + 3] > 0.35 + 0.65 * vnoise(p.lanes[l] * 0.02 - t * 0.35, 3.3)) continue
    const depth = (l >> 2) % 3 // 0 = far and faint
    const cycle = rows + 14
    const head = Math.floor((t * p.lanes[l + 1] * (0.55 + depth * 0.25) + p.lanes[l + 2] * cycle * 3) % cycle)
    const len = 2 + depth * 2 + ((l >> 2) & 1)
    for (let k = 0; k < len; k++) {
      const y = head - k
      const x = Math.floor(p.lanes[l] - y)
      if (y < 0 || y >= rows || x < 0 || x >= cols) continue
      o.fg[y * cols + x] = (depth ? (k === len - 1 ? QUOTE : SLASH) : k ? QUOTE : DOT) | shade(p.rain, Math.max(0.3, (0.45 + depth * 0.27) * (1 - k * 0.1)))
    }
  }
}

// Shared Mumbai geometry, rasterised once per grid size: an elevated view over the
// bay. Gateway of India on its jetty in the foreground, the Taj across the water,
// Marine Drive curving away as a ribbon of lights, the city as a carpet of blocks,
// towers and the Sea Link on the horizon. Seasons never touch this file.
import { hash2, mulberry32 } from '../engine/rng'

export const Mat = {
  None: 0,
  Far: 1,
  Wall: 2,
  Win: 3,
  Gate: 4,
  GateWin: 5,
  Palm: 6,
  Tree: 7,
  Tower: 8,
  Cable: 9,
  Deck: 10,
  Roof: 11,
  Street: 12,
  Plaza: 13,
  Dome: 14,
  Boat: 15,
  Branch: 16,
  Leaf: 17,
  Shore: 18,
  Side: 19,
  Road: 20,
  Curb: 21,
  Lane: 22,
  Lantern: 23,
  People: 24,
  GateRoof: 25,
  GateSide: 26,
  RoadFar: 27,
  GateDome: 28,
} as const

export const Reg = { Sky: 0, City: 1, Water: 2, Road: 3 } as const

/** kind 0 road lamp, 1 shore / plaza lamp, 2 red beacon, 3 bridge lamp, 4 glow only (not drawn) */
export interface Light {
  x: number
  y: number
  kind: 0 | 1 | 2 | 3 | 4
}

export interface Boat {
  x: number
  y: number
  size: number
  type: number
  ph: number
}

export interface Scene {
  cols: number
  rows: number
  /** Horizon row: sky above, ground and sea from here down. */
  hz: number
  ch: Uint8Array
  mat: Uint8Array
  /** 1 where a structure hides what is behind it. */
  solid: Uint8Array
  /** 0 near, 1 mid-distance, 2 far: used for atmospheric haze. */
  depth: Uint8Array
  /** Stable per-cell random byte (window lighting, dithering). */
  seed: Uint8Array
  reg: Uint8Array
  /** Perspective depth per row: 0 at the horizon, 1 at the bottom edge. */
  dRow: Float32Array
  /** Road cells, with lateral position (-1 left kerb .. 1 right kerb), distance along the
   *  road in road-widths (grows away from the viewer) and half-width in columns. */
  roadIdx: Int32Array
  roadLat: Float32Array
  roadS: Float32Array
  roadHw: Float32Array
  lights: Light[]
  /** Building id per cell (0 = none): lets every building carry its own tone and lighting. */
  bid: Uint8Array
  /** Road centre line, near to far: position, half-width (columns) and distance in road-widths. */
  path: { x: Float32Array; y: Float32Array; hw: Float32Array; s: Float32Array }
  /** The road in front of the Taj: rows y and y + 1 along columns 0..x1, a quarter turn about
   *  (x1, y - 1.6), then the street inland: left column and width of each row from y - 2 upward. */
  prom: { y: number; x1: number; sx: number[]; sw: number[] }
  /** The flag over the Gateway: top-left cell at rest, and width. It is three rows tall. */
  flag: { x: number; y: number; w: number }
  /** Boats at anchor: size 0 (far, tiny) .. 3 (near, detailed). */
  boats: Boat[]
  /** How strongly each sea cell catches the static lights above it (lamp reflections). */
  glow: Float32Array
  /** Cells along the seaward kerb where monsoon waves break. */
  spray: Int32Array
}

const PALM = ['  ___\\|/___  ', ' /  _\\|/_  \\ ', '/  / /|\\ \\  \\', '  /  /|\\  \\  ', '    / | \\    ']
/** Footprint (columns, rows) a boat of each size needs. */
export const BOAT_BOX = [[3, 1], [7, 2], [11, 3], [17, 5]]

const FACADE: ((dx: number, dy: number) => string)[] = [
  () => ':',
  (dx, dy) => ((dx + dy) % 2 ? '.' : ':'),
  (_dx, dy) => (dy % 2 ? '=' : '-'),
  (dx, dy) => ((dx + dy) % 2 ? '#' : ':'),
  (dx, dy) => (dx % 2 ? (dy % 2 ? 'o' : ':') : '|'),
  (dx) => (dx % 2 ? '|' : ':'),
  (dx, dy) => (dy % 3 === 0 ? '=' : dx % 2 ? 'H' : ':'),
  (dx, dy) => (dy % 2 ? '%' : dx % 2 ? ':' : '.'),
]

// Silhouettes for the skyline. Each answers, for a point u across the tower (-1..1) and v down it
// (0 = top, 1 = ground): ' ' for sky, 'w' for a windowed face, 's' for a shaded recess, 'r' for a
// red roof, or the glyph of a solid part. e is one cell's width in u, dv one row's height in v.
type Shape = (u: number, v: number, e: number, dv: number) => string
// ' ' outside a half-width, a glyph on its edge, '' inside
const rim = (u: number, half: number, e: number, l = '/', r = '\\') => (Math.abs(u) > half ? ' ' : Math.abs(u) > half - e ? (u < 0 ? l : r) : '')
const SHAPES: Record<string, Shape> = {
  slab: () => 'w',
  // a stepped crown under a mast
  crown: (u, v, e) => (v < 0.05 ? (Math.abs(u) < e * 0.6 ? '|' : ' ') : v < 0.09 ? (Math.abs(u) < 0.4 ? '#' : ' ') : v < 0.13 ? (Math.abs(u) < 0.72 ? '#' : ' ') : 'w'),
  // a rounded glass top
  rounded: (u, v, e) => (v < 0.1 ? rim(u, Math.sqrt(1 - ((0.1 - v) / 0.1) ** 2), e, '(', ')') || 'w' : 'w'),
  // a top that sweeps up to one side like a sail
  sail: (u, v, _e, dv) => (v < 0.15 * ((1 - u) / 2) ** 1.5 ? ' ' : v < 0.15 * ((1 - u) / 2) ** 1.5 + dv ? '/' : 'w'),
  // The Imperial: needle, cone and banded drum on a shaft that steps out lower down
  imperial: (u, v, e) =>
    v < 0.04 ? (Math.abs(u) < e * 0.6 ? '|' : ' ') : v < 0.15 ? rim(u, 0.14 + (0.76 * (v - 0.04)) / 0.11, e) || '#' : v < 0.2 ? (Math.abs(u) > 0.9 ? ' ' : '=') : v < 0.7 && Math.abs(u) > 0.9 ? ' ' : 'w',
  // Antilia: blocks of floors stacked off-centre, with open garden levels between them
  antilia: (u, v, e, dv) => {
    const k = Math.min(10, Math.floor(v * 11))
    const l = [-0.5, -1, -0.7, -1, -0.4, -0.9, -1, -0.6, -1, -0.8, -1][k], r = [1, 0.7, 1, 0.5, 1, 0.8, 0.6, 1, 0.9, 1, 1][k]
    if (u < l || u > r) return ' '
    if (Math.floor((v - dv) * 11) !== k) return '=' // the slab on top of each block
    return k % 3 === 1 ? (u - l < e || r - u < e ? '|' : ' ') : 'w'
  },
  // Palais Royale: a sheer shaft between two piers with a dark slot down the middle, set back at the very top
  palais: (u, v, e) => (v < 0.04 ? (Math.abs(u) > 0.7 ? ' ' : '=') : Math.abs(u) > 1 - e ? '|' : Math.abs(u) < e * 0.6 ? 's' : 'w'),
  // Kohinoor Square: a glass wedge, narrower towards a top cut on the slant
  kohinoor: (u, v, _e, dv) => (Math.abs(u) > 0.8 + 0.2 * v || v < 0.11 * ((u + 1) / 2) ? ' ' : v < 0.11 * ((u + 1) / 2) + dv ? '\\' : 'w'),
  // World One and its sisters: rounded setbacks stepping in to a narrow crown
  worldone: (u, v, e) => (v < 0.34 ? rim(u, v < 0.05 ? 0.3 : v < 0.12 ? 0.5 : v < 0.22 ? 0.72 : 0.88, e, '(', ')') || 'w' : 'w'),
  // Lokhandwala Minerva: two slabs under one crown, a recess between them bridged at intervals
  minerva: (u, v, e) => (v < 0.03 ? '=' : Math.abs(u) < Math.max(0.2, e) && Math.abs(v - 0.35) > 0.02 && Math.abs(v - 0.65) > 0.02 ? 's' : 'w'),
  // One Avighna Park: twin towers joined by an arched crown and a sky bridge
  arch: (u, v) => (Math.abs(u) > 0.34 ? 'w' : v < 0.05 ? '=' : v < 0.09 ? (Math.abs(u) > 0.34 * ((v - 0.05) / 0.04) ? '#' : ' ') : Math.abs(v - 0.5) < 0.012 ? '=' : ' '),
  // Shreepati Arcade: a red tiered roof
  pagoda: (u, v, e) => (v < 0.03 ? (Math.abs(u) < e * 0.6 ? 'i' : ' ') : v < 0.14 ? (Math.abs(u) > (v - 0.03) / 0.11 ? ' ' : 'r') : 'w'),
}

// The horizon skyline, modelled on real towers, roughly south to north (left to right): fx is the
// position across the frame, w the width in columns at a 300-column frame, m the height in metres
// (heights are to scale with each other; Palais Royale at 320 m is the tallest), n how many stand
// side by side.
const SKYLINE: { fx: number; w: number; m: number; kind: string; style: number; n?: number }[] = [
  { fx: 0.034, w: 4, m: 107, kind: 'slab', style: 2 }, // Air India Building, Nariman Point
  { fx: 0.054, w: 3, m: 105, kind: 'slab', style: 0 }, // Express Towers
  { fx: 0.07, w: 4, m: 117, kind: 'slab', style: 5 }, // Oberoi Trident
  { fx: 0.092, w: 3, m: 118, kind: 'rounded', style: 6 }, // Phiroze Jeejeebhoy Towers (stock exchange)
  { fx: 0.11, w: 3, m: 156, kind: 'slab', style: 0 }, // World Trade Centre, Cuffe Parade
  { fx: 0.13, w: 3, m: 154, kind: 'pagoda', style: 4 }, // Shreepati Arcade
  { fx: 0.15, w: 3, m: 190, kind: 'rounded', style: 1, n: 2 }, // Orchid Enclave 1 & 2
  { fx: 0.181, w: 3, m: 262, kind: 'crown', style: 1 }, // Nathani Heights
  { fx: 0.198, w: 4, m: 256, kind: 'imperial', style: 3, n: 2 }, // The Imperial I & II
  { fx: 0.237, w: 5, m: 174, kind: 'antilia', style: 3 }, // Antilia, beside them as from Mahalaxmi
  { fx: 0.262, w: 4, m: 282, kind: 'rounded', style: 0 }, // Piramal Aranya Arav
  { fx: 0.281, w: 5, m: 301, kind: 'minerva', style: 5 }, // Lokhandwala Minerva
  { fx: 0.305, w: 3, m: 279, kind: 'slab', style: 7 }, // Piramal Mahalaxmi North Tower
  { fx: 0.321, w: 7, m: 260, kind: 'arch', style: 1 }, // One Avighna Park
  { fx: 0.352, w: 3, m: 222, kind: 'slab', style: 2 }, // Crescent Bay towers, stepping down
  { fx: 0.365, w: 3, m: 206, kind: 'slab', style: 2 },
  { fx: 0.378, w: 3, m: 187, kind: 'slab', style: 2 },
  { fx: 0.394, w: 4, m: 267, kind: 'sail', style: 4, n: 2 }, // Omkar 1973 A & B
  { fx: 0.437, w: 5, m: 320, kind: 'palais', style: 5 }, // Palais Royale
  { fx: 0.462, w: 4, m: 260, kind: 'rounded', style: 7 }, // Three Sixty West Tower B
  { fx: 0.479, w: 4, m: 256, kind: 'rounded', style: 7 }, // Three Sixty West Tower A
  { fx: 0.497, w: 3, m: 250, kind: 'crown', style: 2 }, // Four Seasons Private Residences
  { fx: 0.513, w: 5, m: 280, kind: 'worldone', style: 5 }, // World One
  { fx: 0.535, w: 4, m: 278, kind: 'worldone', style: 5 }, // World View
  { fx: 0.552, w: 4, m: 223, kind: 'worldone', style: 5 }, // World Crest
  { fx: 0.571, w: 3, m: 268, kind: 'slab', style: 0, n: 3 }, // Lodha The Park: Adrina, Kiara, Marquise
  { fx: 0.611, w: 3, m: 266, kind: 'slab', style: 6 }, // Trump Tower Mumbai
  { fx: 0.626, w: 3, m: 196, kind: 'sail', style: 3 }, // Indiabulls Sky
  { fx: 0.64, w: 3, m: 250, kind: 'crown', style: 1 }, // Ahuja Tower
  { fx: 0.657, w: 4, m: 202, kind: 'kohinoor', style: 3 }, // Kohinoor Square
]

// Marine Drive centre line, near to far, as fractions of the grid.
const ROAD_PTS: [number, number][] = [
  [0.95, 1.08], [0.84, 0.89], [0.71, 0.73], [0.61, 0.62], [0.578, 0.55], [0.6, 0.5],
  [0.662, 0.465], [0.705, 0.44], [0.703, 0.415], [0.66, 0.395], [0.6, 0.38],
]
// Far shore of the bay, left to right.
const BAY: [number, number][] = [[0, 0.6], [0.12, 0.615], [0.3, 0.6], [0.45, 0.615], [0.62, 0.64]]

const lerpPath = (pts: [number, number][], fx: number) => {
  for (let i = 1; i < pts.length; i++) if (fx <= pts[i][0]) return pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * (fx - pts[i - 1][0])) / (pts[i][0] - pts[i - 1][0])
  return pts[pts.length - 1][1]
}

/** `pad` rows of extra foreground are added below the composed frame, for the strip a phone's
 *  own bars and the floating controls cover: nothing that matters is drawn there. */
export function buildScene(cols: number, total: number, pad = 0): Scene {
  const rows = total - pad // the composed frame: every fraction below is of this
  const n = cols * total
  const ch = new Uint8Array(n).fill(32)
  const mat = new Uint8Array(n)
  const solid = new Uint8Array(n)
  const depth = new Uint8Array(n)
  const seed = new Uint8Array(n)
  const reg = new Uint8Array(n)
  const bid = new Uint8Array(n)
  for (let i = 0; i < n; i++) seed[i] = hash2(i % cols, (i / cols) | 0) * 256

  const hz = Math.round(rows * 0.34)
  const dRow = new Float32Array(total)
  for (let y = hz; y < total; y++) dRow[y] = Math.min(1, (y - hz) / (rows - 1 - hz))
  const kx = cols / 300
  const ky = hz / 30
  const kr = rows / 88
  const rnd = mulberry32(0x4d554d42)
  const lights: Light[] = []

  /** s: 1 solid, 0 see-through, omitted = leave as is. */
  const put = (x: number, y: number, c: string, m: number, s?: 0 | 1, d = 0, id = 0) => {
    if (x < 0 || x >= cols || y < 0 || y >= total) return
    const i = y * cols + x
    ch[i] = c.charCodeAt(0)
    mat[i] = m
    depth[i] = d
    bid[i] = id
    if (s !== undefined) solid[i] = s
  }
  const idOf = (a: number, b: number) => 1 + ((hash2(a * 7 + 3, b * 13 + 1) * 254) | 0)

  // A building as a volume: parapet, a lit left edge, a windowed face and a shadowed right side.
  const block = (x0: number, w: number, top: number, bot: number, style: number, layer = 0) => {
    const id = idOf(x0 + top * 31, w + bot * 17)
    const wall = layer === 2 ? Mat.Far : Mat.Wall
    const side = w >= 4 ? (w >= 9 ? 2 : 1) : 0
    for (let x = x0; x < x0 + w; x++) put(x, top - 1, '_', wall, undefined, layer, id)
    for (let y = top; y <= bot; y++)
      for (let x = x0; x < x0 + w; x++) {
        const dx = x - x0
        if (dx >= w - side) put(x, y, (bot - y) % 2 ? ':' : '|', Mat.Side, 1, layer, id)
        else if (w >= 6 && dx === 0) put(x, y, '|', wall, 1, layer, id)
        else put(x, y, FACADE[style](dx, bot - y), Mat.Win, 1, layer, id)
      }
  }

  const sprite = (lines: string[], x0: number, base: number, m: (c: string, r: number) => number) =>
    lines.forEach((line, r) => {
      const y = base - lines.length + 1 + r
      const first = line.search(/\S/)
      const last = line.trimEnd().length - 1
      for (let x = first; x <= last; x++) {
        if (line[x] === '~') put(x0 + x, y, ' ', Mat.None, 0)
        else put(x0 + x, y, line[x], m(line[x], r), 1)
      }
    })

  // ASCII line: steep runs use / \ |, shallow runs pick ' - _ by where the line crosses the cell.
  const line = (x0: number, y0: number, x1: number, y1: number, m: number, d = 0) => {
    const dx = x1 - x0
    const dy = y1 - y0
    if (Math.abs(dy) >= Math.abs(dx) * 0.6) {
      const c = Math.abs(dx) < Math.abs(dy) * 0.3 ? '|' : dx * dy < 0 ? '/' : '\\'
      if (Math.abs(dy) >= Math.abs(dx))
        for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) put(Math.round(x0 + (dx * (y - y0)) / dy), y, c, m, undefined, d)
      else for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) put(x, Math.round(y0 + (dy * (x - x0)) / dx), c, m, undefined, d)
      return
    }
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) {
      const yf = y0 + (dy * (x - x0)) / dx
      const row = Math.round(yf)
      const f = yf - row + 0.5
      put(x, row, f < 0.34 ? "'" : f < 0.67 ? '-' : '_', m, undefined, d)
    }
  }

  // ---- Marine Drive: sample the centre line (Catmull-Rom), then classify every ground cell
  //      by its nearest point on it: on the road, city side or sea side. ----
  const M = 420
  const ROAD = pad ? [[1.21, 1.53] as [number, number], ...ROAD_PTS] : ROAD_PTS // carry the road on down through the padding
  const px = new Float32Array(M), py = new Float32Array(M), phw = new Float32Array(M), ps = new Float32Array(M)
  for (let k = 0; k < M; k++) {
    const u = (k / (M - 1)) * (ROAD.length - 1)
    const i = Math.min(ROAD.length - 2, Math.floor(u))
    const f = u - i
    const p0 = ROAD[Math.max(0, i - 1)], p1 = ROAD[i], p2 = ROAD[i + 1], p3 = ROAD[Math.min(ROAD.length - 1, i + 2)]
    const cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f)
    px[k] = cr(p0[0], p1[0], p2[0], p3[0]) * cols
    py[k] = cr(p0[1], p1[1], p2[1], p3[1]) * rows
    phw[k] = Math.max(0.55, cols * 0.072 * Math.max(0, (py[k] / rows - 0.355) / 0.645) ** 1.25)
    if (k) ps[k] = ps[k - 1] + Math.hypot(px[k] - px[k - 1], (py[k] - py[k - 1]) * 1.8) / (2 * phw[k])
  }
  const roadIdx: number[] = [], roadLat: number[] = [], roadS: number[] = [], roadHw: number[] = []
  const spray: number[] = []
  for (let y = hz; y < total; y++)
    for (let x = 0; x < cols; x++) {
      let best = 1e9, bk = 0
      for (let k = 0; k < M; k += 2) {
        const dd = (x - px[k]) ** 2 + ((y - py[k]) * 1.8) ** 2
        if (dd < best) {
          best = dd
          bk = k
        }
      }
      const k1 = Math.min(M - 1, bk + 2), k0 = Math.max(0, bk - 2)
      const tx = px[k1] - px[k0], ty = (py[k1] - py[k0]) * 1.8
      const side = tx * ((y - py[bk]) * 1.8) - ty * (x - px[bk]) < 0 ? -1 : 1 // -1 = city side (left of travel)
      const lat = (side * Math.sqrt(best)) / phw[bk]
      const i = y * cols + x
      const fx = x / cols, fy = y / rows
      if (Math.abs(lat) <= 1 && fy > 0.385) {
        reg[i] = Reg.Road
        const hw = phw[bk]
        roadIdx.push(i)
        roadLat.push(lat)
        roadS.push(ps[bk])
        roadHw.push(hw)
        solid[i] = 1
        if (hw < 2) put(x, y, Math.floor(ps[bk] * 5) & 1 ? '*' : ':', Mat.RoadFar, 1, 1) // far away: just a thread of light
        else if (Math.abs(lat) > 1 - 1.05 / hw) {
          put(x, y, (x + y * 2) % 3 ? '=' : 'H', Mat.Curb, 1) // the banister down each side: rail, post, rail
          if (lat > 0 && fy > 0.47 && fy < 0.93) spray.push(i)
        } else if (Math.abs(lat) < 0.55 / hw && ps[bk] * 5 - Math.floor(ps[bk] * 5) < 0.5) put(x, y, ':', Mat.Lane, 1)
        else put(x, y, seed[i] < 90 ? ':' : seed[i] < 200 ? '.' : ' ', Mat.Road, 1)
        continue
      }
      // headland beyond the far end of the road, pointing out to sea
      const spit = fy < 0.372 ? 0.7 + ((fy - 0.34) / 0.032) * 0.17 : 0.87 - ((fy - 0.372) / 0.045) * 0.25
      if (fy <= 0.385) reg[i] = fx < spit ? Reg.City : Reg.Water
      else if (side < 0) reg[i] = fy < lerpPath(BAY, fx) ? Reg.City : Reg.Water
      else reg[i] = fy < 0.445 && fx < spit ? Reg.City : Reg.Water
    }
  // lamps down both kerbs: the Queen's Necklace
  for (let k = 2, next = 0.2; k < M - 2; k++) {
    if (ps[k] < next) continue
    next = ps[k] + 0.3
    const tx = px[k + 2] - px[k - 2], ty = (py[k + 2] - py[k - 2]) * 1.8
    const len = Math.hypot(tx, ty) || 1
    for (const sgn of [-1, 1]) {
      const x = Math.round(px[k] + ((sgn * -ty) / len) * (phw[k] + 0.6))
      const y = Math.round(py[k] + ((sgn * tx) / len / 1.8) * (phw[k] + 0.6))
      if (x >= 0 && x < cols && y > hz && y < total) lights.push({ x, y, kind: phw[k] < 2 ? 4 : 0 })
    }
  }

  // ---- the city from above: bands of blocks that grow towards the viewer. Each block has a
  //      roof edge and a windowed face; some are parks, a few are empty lots. ----
  for (let y = hz, band = 0; y < rows; band++) {
    const d = dRow[y]
    const bh = Math.max(1, Math.round((d < 0.07 ? 1 : d < 0.2 ? 2 : d < 0.33 ? 3 : 4) * kr))
    for (let x = -((hash2(band, 5) * 8) | 0); x < cols; ) {
      const bw = Math.max(2, Math.round((2.5 + d * 16) * kx * (0.7 + 0.6 * hash2(band, x + 99))))
      const h = hash2(band * 131 + x, 7)
      const style = ((h * 977) | 0) % 8
      const id = idOf(band * 57 + x, bw)
      const gap = bw >= 9 ? 2 : 1
      const roofH = Math.max(1, Math.round(bh * 0.3))
      const sideW = bw >= 7 ? (bw >= 13 ? 2 : 1) : 0
      const hazeD = d < 0.1 ? 2 : d < 0.25 ? 1 : 0
      for (let by = 0; by < bh; by++)
        for (let bx = 0; bx < bw; bx++) {
          const cx = x + bx, cy = y + by
          if (cx < 0 || cx >= cols || cy >= rows || reg[cy * cols + cx] !== Reg.City) continue
          const r = hash2(cx, cy + 400)
          if (bx >= bw - gap) put(cx, cy, by === bh - 1 && r < 0.3 ? '.' : r < 0.06 ? '%' : ' ', r < 0.06 && by < bh - 1 ? Mat.Tree : Mat.Street, 1, hazeD) // street: lamps, the odd tree
          else if (h < 0.1) put(cx, cy, '%&@*%&'[(r * 6) | 0], Mat.Tree, 1, hazeD) // park
          else if (h < 0.14) put(cx, cy, r < 0.1 ? '.' : ' ', Mat.Street, 1, hazeD) // open lot
          else if (bh === 1) put(cx, cy, ".:'\"n*:."[(r * 8) | 0], Mat.Win, 1, hazeD, id)
          else if (by < roofH) put(cx, cy, by === 0 ? '_' : r < 0.07 ? 'n' : r < 0.12 ? 'o' : r < 0.45 ? '.' : ' ', Mat.Roof, 1, hazeD, id) // roof, with tanks and dishes
          else if (bx >= bw - gap - sideW) put(cx, cy, (bh - by) % 2 ? ':' : '|', Mat.Side, 1, hazeD, id)
          else put(cx, cy, FACADE[style](bx, bh - 1 - by), Mat.Win, 1, hazeD, id)
        }
      x += bw
    }
    y += bh
  }
  // avenues converging on the far city, picked out by their street lights
  for (const fx0 of [0.06, 0.2, 0.36, 0.5]) {
    const yEnd = Math.round(lerpPath(BAY, fx0) * rows) - 2
    for (let y = hz + 1; y < yEnd; y++) {
      const x = Math.round((0.4 + (fx0 - 0.4) * ((y - hz) / (yEnd - hz))) * cols)
      if (reg[y * cols + x] === Reg.City) put(x, y, y & 1 ? ':' : '.', Mat.Street, 1, dRow[y] < 0.2 ? 1 : 0)
    }
  }

  // ---- the skyline on the horizon: low blocks, ordinary towers, then the real ones (see SKYLINE) ----
  for (let i = 0; i < 40; i++) {
    const w = 2 + ((rnd() * 3) | 0)
    block(Math.round(cols * (0.03 + rnd() * 0.66)), w, hz - Math.round((2 + rnd() * 5) * ky), hz, (rnd() * 8) | 0, 2)
  }
  for (let i = 0; i < 22; i++) {
    // ordinary towers standing between the famous ones
    const w = Math.max(2, Math.round((2 + ((rnd() * 2) | 0)) * Math.max(0.8, kx)))
    block(Math.round(cols * (0.03 + rnd() * 0.65)), w, hz - Math.round(((120 + rnd() * 90) / 16) * ky), hz, (rnd() * 8) | 0, 2)
  }
  for (const t of SKYLINE) {
    const w = Math.max(2, Math.round(t.w * Math.max(0.8, kx))), H = Math.round((t.m / 16) * ky)
    for (let k = 0; k < (t.n ?? 1); k++) {
      const x0 = Math.round(cols * t.fx) + k * (w + 1), id = idOf(x0, t.m)
      for (let r = 0; r <= H; r++)
        for (let c = 0; c < w; c++) {
          const g = SHAPES[t.kind]((2 * (c + 0.5)) / w - 1, r / H, 2 / w, 1 / H)
          if (g === ' ') continue
          if (g === 'w' && w >= 4 && c === w - 1) put(x0 + c, hz - H + r, (H - r) % 2 ? ':' : '|', Mat.Side, 1, 2, id) // the face in shadow
          else if (g === 'w') put(x0 + c, hz - H + r, FACADE[t.style](c, H - r), Mat.Win, 1, 2, id)
          else put(x0 + c, hz - H + r, g === 's' ? ':' : g === 'r' ? '#' : g, g === 's' ? Mat.Side : g === 'r' ? Mat.Dome : Mat.Far, 1, 2, id)
        }
      if (t.m >= 250) lights.push({ x: x0 + (w >> 1), y: hz - H - 1, kind: 2 }) // aircraft warning light
    }
  }

  // ---- Bandra-Worli Sea Link, far across the water ----
  {
    const deck = hz - 1
    const th = Math.max(4, Math.round(6 * ky))
    for (let x = Math.round(cols * 0.7); x < cols; x++) {
      put(x, deck, '=', Mat.Deck, 1, 2)
      if (x % Math.max(4, Math.round(7 * kx)) === 0) put(x, hz, '|', Mat.Deck, 1, 2)
      if (x % 2 === 0) lights.push({ x, y: deck, kind: 4 })
    }
    for (const fx of [0.8, 0.905]) {
      const tx = Math.round(cols * fx)
      const reach = Math.round(13 * kx)
      for (let j = 1; j <= 3; j++) {
        line(tx - 1, deck - th + j, tx - Math.round((reach * j) / 3), deck - 1, Mat.Cable, 2)
        line(tx + 1, deck - th + j, tx + Math.round((reach * j) / 3), deck - 1, Mat.Cable, 2)
      }
      for (let y = deck - th; y <= hz; y++) put(tx, y, '|', Mat.Tower, 1, 2)
      put(tx, deck - th - 1, 'A', Mat.Tower, 1, 2)
      lights.push({ x: tx, y: deck - th - 2, kind: 2 })
    }
  }

  // ---- taller buildings standing up out of the carpet, far ones first ----
  const mids: [number, number, number][] = []
  for (let i = 0; i < 46; i++) mids.push([hz + 2 + Math.floor(rnd() * (rows * 0.26)), Math.floor(rnd() * cols * 0.62), rnd()])
  mids.sort((a, b) => a[0] - b[0])
  for (const [base, x0, r] of mids) {
    if (reg[base * cols + x0] !== Reg.City) continue
    const d = dRow[base]
    const w = Math.max(2, Math.round((2 + d * 15) * (0.7 + 0.6 * r)))
    const h = Math.round(2 + d * (9 + 16 * hash2(x0, base)))
    if (reg[base * cols + Math.min(cols - 1, x0 + w)] !== Reg.City) continue
    block(x0, w, base - h + 1, base, ((r * 97) | 0) % 8, d < 0.12 ? 2 : d < 0.26 ? 1 : 0)
  }

  // ---- far shore of the bay: sea wall, trees, promenade lamps, and the Taj ----
  for (let x = 0; x < cols; x++)
    for (let y = hz + 1; y < rows; y++) {
      if (reg[y * cols + x] !== Reg.Water || reg[(y - 1) * cols + x] !== Reg.City) continue
      if (x < cols * 0.62 && y > rows * 0.5) {
        put(x, y - 1, '%&@%'[(seed[y * cols + x] >> 6) & 3], Mat.Tree, 1)
        if (x % 4 === 1) lights.push({ x, y: y - 1, kind: 1 })
      } else if (x % 3 === 0) lights.push({ x, y: y - 1, kind: 4 })
      put(x, y, x < cols * 0.62 ? '=' : '_', Mat.Shore, 1)
      break
    }
  let prom: Scene['prom'] = { y: 0, x1: -1, sx: [], sw: [] }
  let flag = { x: 0, y: 0, w: 0 }
  {
    // The Taj Mahal Palace: a long lit facade of bays under red domes, with its tower block beside it
    const W = Math.round(58 * kx) | 1, H = Math.max(4, Math.round(8 * kr))
    const xm = Math.round(cols * 0.175), x0 = xm - (W >> 1)
    const base = Math.round(lerpPath(BAY, 0.175) * rows) - 1
    block(x0 + W + 2, Math.round(9 * kx), base - Math.round(H * 2.3), base, 0)
    for (let u = 0; u < W; u++)
      for (let v = 0; v < H; v++) {
        const edge = u === 0 || u === W - 1
        const bay = Math.abs(u - (W >> 1)) <= Math.round(5 * kx) // the central projecting bay
        const c = edge ? '|' : v === H - 1 ? '=' : v % 2 ? (u % 2 ? ':' : '|') : u % 2 ? 'n' : bay ? '#' : '.'
        put(x0 + u, base - v, c, edge || v === H - 1 ? Mat.Wall : Mat.GateWin, 1)
      }
    const dome = (cx: number, r: number, top: number) => {
      for (let j = 0; j <= r; j++) for (let x = -(r - j); x <= r - j; x++) put(cx + x, top - j, Math.abs(x) === r - j ? (x < 0 ? '/' : x > 0 ? '\\' : 'A') : '#', Mat.Dome, 1)
      put(cx, top - r - 1, 'i', Mat.Dome)
    }
    for (let x = -Math.round(4 * kx); x <= Math.round(4 * kx); x++) for (let j = 1; j <= 2; j++) put(xm + x, base - H + 1 - j, Math.abs(x) === Math.round(4 * kx) ? '|' : '#', Mat.Dome, 1)
    dome(xm, Math.round(4 * kx), base - H - 2)
    for (const f of [0.04, 0.26, 0.74, 0.96]) dome(x0 + Math.round(W * f), Math.max(1, Math.round(1.6 * kx)), base - H)
    for (let x = x0; x < x0 + W; x += 2) lights.push({ x, y: base, kind: 4 })
    // The promenade between the hotel and the sea: two lanes of road, a pavement with people on it,
    // then the parapet of the sea wall with its lamps.
    prom = { y: base + 1, x1: Math.min(cols - 1, x0 + W + 2 + Math.round(9 * kx) + 3), sx: [], sw: [] }
    for (let x = 0; x <= prom.x1; x++) {
      for (let j = 1; j <= 4; j++) reg[(base + j) * cols + x] = Reg.City
      put(x, base + 1, ' ', Mat.Road, 1)
      put(x, base + 2, ' ', Mat.Road, 1)
      const stroller = hash2(x, 91) < 0.3
      put(x, base + 3, stroller ? 'i' : '.', stroller ? Mat.People : Mat.Plaza, 1)
      put(x, base + 4, x % 3 ? '=' : 'H', Mat.Shore, 1)
      if (x % 5 === 2) lights.push({ x, y: base + 4, kind: 1 })
    }
    // At its far end the promenade sweeps round the corner as a quarter turn (road inside, then the
    // pavement, then the parapet on the seaward side), and the road runs off inland between the buildings.
    const cx = prom.x1, cy = base - 0.6 // centre of the turn; distances below are in columns
    for (let y = base; y <= base + 4; y++)
      for (let x = cx + 1; x <= cx + 10 && x < cols; x++) {
        const d = Math.hypot(x - cx, (y - cy) * 1.8)
        if (d < 2 || d > 9.2) continue
        reg[y * cols + x] = Reg.City
        if (d <= 5.6) put(x, y, ' ', Mat.Road, 1)
        else if (d <= 7.4) put(x, y, hash2(x, y) < 0.3 ? 'i' : '.', hash2(x, y) < 0.3 ? Mat.People : Mat.Plaza, 1)
        else {
          put(x, y, (x + y) % 3 ? '=' : 'H', Mat.Shore, 1)
          if ((x + y) % 4 === 0) lights.push({ x, y, kind: 1 })
        }
      }
    for (let v = 1, up = Math.round(H * 1.7); v <= up; v++) {
      const w = v < up * 0.45 ? 4 : v < up * 0.75 ? 3 : 2 // narrower as it recedes
      for (let k = 0; k < w; k++) put(cx + 2 + (v >> 2) + k, base - v, ' ', Mat.Road, 1)
      prom.sx.push(cx + 2 + (v >> 2))
      prom.sw.push(w)
      if (v % 3 === 0) lights.push({ x: cx + 2 + (v >> 2) + w, y: base - v, kind: 1 })
    }
  }

  // Rajabai Clock Tower, standing over the old Fort district behind the Taj
  {
    const x0 = Math.round(cols * 0.305), base = Math.round(lerpPath(BAY, 0.305) * rows) - 2
    sprite(['  i  ', ' /#\\ ', ' |O| ', ' |#| ', ' |:| ', ' |:| ', ' |n| '], x0, base, (c) => (c === 'O' ? Mat.Lantern : Mat.Gate))
  }

  // ---- Gateway of India, seen three-quarter from above on its quay. Two faces meet at the
  //      near corner and rise away from it (the long sea front to the right, the short side
  //      to the left). As built: a taller central block with the great rounded arch between
  //      two piers, a turret at each of its four corners and a wide low dome on its roof,
  //      between two lower domed halls whose arches hold a pierced stone screen over a doorway. ----
  {
    const g = Math.max(0.62, Math.min(2.2, cols / 300))
    const W = Math.round(44 * g), D = Math.round(21 * g), H = Math.max(8, Math.round(rows * 0.148))
    const s1 = 0.14, s2 = 0.27 // rows climbed per column along each face
    const xc = Math.round(cols * 0.125), yc = Math.round(rows * 0.94)
    const quay = Math.round(26 * g)
    const ground = (x: number) => (x >= xc ? yc - (x - xc) * s1 : yc - (xc - x) * s2) + 2
    const onQuay = (x: number, y: number) =>
      y > ground(x) && y < yc + quay * s2 - (x - xc - quay) * s1 && x < xc + W + 3 + (y - yc + W * s1) / s2
    for (let y = hz; y < total; y++)
      for (let x = 0; x < cols; x++) {
        if (!onQuay(x, y)) continue
        const r = hash2(x, y + 77)
        reg[y * cols + x] = Reg.City
        if (!onQuay(x, y + 1) && y < total - 1) put(x, y, '=', Mat.Shore, 1)
        else if (!onQuay(x + 1, y) && x < cols - 1) put(x, y, '\\', Mat.Shore, 1)
        else if (r < 0.08) put(x, y, 'i:.'[(r * 37) | 0], Mat.People, 1)
        else put(x, y, (x + y) % 2 ? ' ' : '.', Mat.Plaza, 1)
        if ((!onQuay(x, y + 1) || !onQuay(x + 1, y)) && (x + y) % 5 === 0) lights.push({ x, y, kind: 1 })
      }

    const T = Math.max(2, Math.round(W * 0.085)) // the piers at the corners of the central block
    const Hw = Math.max(6, Math.round(H * 0.76)) // the side halls stop a storey below the central block
    const TT = Math.round(H * 1.4) // turret tops
    const bay = Math.round(W * 0.28), uL = Math.round((W - bay - 2 * T) / 2), uR = uL + 2 * T + bay // central block, pier to pier
    const shaft = (k: number, n: number) => '|#|'[Math.min(2, Math.round((k / Math.max(1, n - 1)) * 2))]
    // half-width at height v of a rounded, faintly pointed arch: straight jambs up to k, then the head
    const arc = (v: number, hw: number, ah: number, k: number) => (v < ah * k ? hw : v >= ah ? -1 : hw * (1 - ((v - ah * k) / (ah - ah * k)) ** 2) ** 0.62)
    // ' ' inside the arch, a glyph on its moulding, '' outside
    const arched = (du: number, left: boolean, v: number, hw: number, ah: number, k: number): string => {
      const o = arc(v, hw, ah, k)
      if (du < o) return ' '
      if (v > ah || du >= Math.max(o, 0) + Math.max(1.3, arc(v - 1, hw, ah, k) - Math.max(o, 0))) return ''
      const drop = o - arc(v + 1, hw, ah, k) // how fast the head is closing
      return o < 0 || drop > 2.2 ? '-' : drop < 0.5 ? '|' : left ? '/' : '\\'
    }
    // One face at (u across, v up). Sea front: hall | pier | great arch | pier | hall. Short side: one hall bay.
    const face = (u: number, v: number, w: number, main: boolean): [string, number] => {
      const mid = main && u >= uL && u < uR
      if (mid && (u < uL + T || u >= uR - T)) return [v % 5 === 4 ? '=' : shaft(u - (u < uL + T ? uL : uR - T), T), Mat.Gate] // banded piers
      const top = mid ? H : Hw
      if (v >= top - 1) return ['=', Mat.Gate] // parapet
      if (mid) {
        if (v === Hw - 1) return ['T', Mat.Gate] // bracketed balcony under the upper storey
        if (v >= Hw) return [u % 2 ? 'n' : '|', Mat.GateSide] // upper storey: a row of small screened arches
      } else {
        if (v === top - 2) return [u % 2 ? '-' : '"', Mat.Gate] // pierced parapet
        if (v === top - 3) return ['_', Mat.GateSide] // shadow under the projecting eave
        if (u === 0 || u === w - 1) return ['|', Mat.Gate] // plain corners: the halls have no turrets
      }
      const a = mid ? uL + T : main && u >= uR ? uR : 0, b = mid ? uR - T : main && u < uL ? uL : w
      const du = Math.abs(u + 0.5 - (a + b) / 2), left = u + 0.5 < (a + b) / 2
      if (mid) {
        const c = arched(du, left, v, (b - a) * 0.35, Math.round(H * 0.6), 0.6)
        if (c) return [c, c === ' ' ? Mat.GateSide : Mat.Gate] // (a blank cell shows only its background: the dark archway)
      } else {
        // hall arch: a recessed arched panel, pierced screen in its head, a small arched doorway below
        const hw = Math.max(2.5, (b - a) * 0.21), doorH = Math.max(2, Math.round(Hw * 0.3))
        const door = arched(du, left, v, hw * 0.5, doorH, 0.6)
        if (door === ' ') return [' ', Mat.GateSide]
        const c = arched(du, left, v, hw, Math.round(Hw * 0.66), 0.5)
        if (c === ' ') return v > doorH + 1 ? [(u + v) % 2 ? '#' : '%', Mat.GateSide] : [door || ':', door ? Mat.Gate : Mat.GateSide]
        if (c) return [c, Mat.Gate]
      }
      return [v % 3 === 2 ? '=' : ':', Mat.Gate] // stone courses
    }
    // the part of a turret above the roof: slimmer than its pier, ring balcony, pointed cupola, finial
    const turret = (x: number, yb: number) => {
      const n = Math.max(1, T - 2), x0 = x + ((T - n) >> 1)
      for (let v = H; v < TT; v++) {
        const below = TT - 1 - v
        if (below === 0) put(x0 + (n >> 1), yb - v, 'i', Mat.Gate, 1)
        else if (below === 3 || v === H) for (let k = -1; k <= n; k++) put(x0 + k, yb - v, '=', Mat.Gate, 1)
        else for (let k = 0; k < n; k++) put(x0 + k, yb - v, below > 2 ? shaft(k, n) : n === 1 ? (below === 1 ? 'A' : '#') : k === 0 ? '(/'[2 - below] : k === n - 1 ? ')\\'[2 - below] : '#', Mat.Gate, 1)
      }
    }
    // a flat roof at height h over the bays u0..u1, running back the full depth
    const slab = (u0: number, u1: number, h: number) => {
      for (let u = u0; u <= u1; u++)
        for (let d = 0; d <= D; d++) {
          const y = Math.round(yc - u * s1 - d * s2) - h
          put(xc + u - d, y, d === D ? '_' : y % 2 ? '-' : '=', Mat.GateRoof, 1)
        }
    }
    // a wide, shallow dome sitting on a roof at height h, centred on bay position uc
    const dome = (uc: number, R: number, h: number) => {
      for (let u = uc - R; u <= uc + R; u += 0.5)
        for (let d = D / 2 - R; d <= D / 2 + R; d += 0.5) {
          const q = ((u - uc) ** 2 + (d - D / 2) ** 2) / (R * R)
          if (q < 1) put(Math.round(xc + u - d), Math.round(yc - u * s1 - d * s2 - h - R * 0.22 * Math.sqrt(1 - q)), q > 0.72 ? ':' : q > 0.3 ? '%' : '#', Mat.GateDome, 1)
        }
    }

    // stepped plinth under both faces
    for (let u = -2; u < W + 2; u++) for (let j = 1; j <= 2; j++) put(xc + u, Math.round(yc - u * s1) + j, '=', Mat.GateSide, 1)
    for (let u = 1; u <= D + 1; u++) for (let j = 1; j <= 2; j++) put(xc - u, Math.round(yc - u * s2) + j, '=', Mat.GateSide, 1)
    // back to front: hall roofs and their domes, the central block standing above them, its roof, back turrets, dome
    slab(0, W - 1, Hw)
    for (const uc of [uL / 2, (uR + W) / 2]) dome(uc, Math.min(uL, D) * 0.42, Hw)
    for (let d = 0; d <= D; d++) for (let v = Hw; v < H; v++) put(xc + uL - d, Math.round(yc - uL * s1 - d * s2) - v, v === H - 1 || v === Hw ? '=' : d % 2 ? 'n' : '|', Mat.GateSide, 1)
    slab(uL, uR - 1, H)
    for (const u of [uL, uR - T]) turret(xc + u - D, Math.round(yc - (u + T / 2) * s1 - D * s2))
    dome((uL + uR) / 2, Math.min(uR - uL, D) * 0.42, H)
    for (let u = 1; u <= D; u++) {
      const yb = Math.round(yc - u * s2)
      for (let v = 0; v < Hw; v++) {
        const [c] = face(D - u, v, D, false)
        put(xc - u, yb - v, c, Mat.GateSide, 1) // the side face sits in shadow
      }
    }
    for (let u = 0; u < W; u++) {
      const yb = Math.round(yc - u * s1)
      for (let v = 0; v < (u >= uL && u < uR ? H : Hw); v++) {
        const [c, m] = face(u, v, W, true)
        put(xc + u, yb - v, c, m, 1)
      }
    }
    for (const u of [uL, uR - T]) turret(xc + u, Math.round(yc - (u + T / 2) * s1))
    // the flagpole rising from the crown of the central dome; the flag itself is drawn live
    const poleX = Math.round(xc + (uL + uR) / 2 - D / 2)
    const crown = Math.round(yc - ((uL + uR) / 2) * s1 - (D / 2) * s2 - H - Math.min(uR - uL, D) * 0.42 * 0.22)
    const poleTop = crown - Math.round(H * 0.4) // short enough to stay clear of the promenade behind it
    for (let y = crown - 1; y >= poleTop; y--) put(poleX, y, '|', Mat.Gate, 1)
    flag = { x: poleX + 1, y: poleTop + 1, w: Math.max(5, Math.round(6 * g)) } // a row of headroom for the ripple
    for (let u = 4; u < W; u += 6) lights.push({ x: xc + u, y: Math.round(yc - u * s1) + 3, kind: 4 })
  }

  // ---- boats at anchor (drawn live so they can ride the swell), more of them near the quay ----
  const boats: Boat[] = []
  const taken = new Uint8Array(n)
  for (let i = 0; i < 90; i++) {
    const near = i % 2 === 0
    const x0 = Math.floor(cols * (near ? 0.24 + rnd() * 0.34 : rnd()))
    const y0 = Math.floor(rows * (near ? 0.66 + rnd() * 0.3 : 0.4 + rnd() * 0.58))
    const d = dRow[y0]
    const size = d < 0.2 ? 0 : d < 0.42 ? 1 : d < 0.7 ? 2 : 3
    const [bw, bh] = BOAT_BOX[size]
    let free = true
    for (let y = y0 - bh - 1; y <= y0 + 1 && free; y++)
      for (let x = x0 - 2; x < x0 + bw + 2; x++) {
        const j = y * cols + x
        if (x < 0 || x >= cols || y < hz || y >= rows || reg[j] !== Reg.Water || mat[j] || taken[j]) {
          free = false
          break
        }
      }
    if (!free) continue
    for (let y = y0 - bh - 1; y <= y0 + 1; y++) for (let x = x0 - 2; x < x0 + bw + 2; x++) taken[y * cols + x] = 1
    boats.push({ x: x0, y: y0, size, type: (rnd() * 4) | 0, ph: rnd() * 6.28 })
    lights.push({ x: x0 + (bw >> 1), y: y0, kind: 4 })
  }

  // ---- palms framing the bottom-right corner ----
  for (const [fx, h] of [[0.972, 15], [0.94, 9]]) {
    const x0 = Math.round(cols * fx) - 6
    const top = rows - Math.round(h * Math.max(0.7, rows / 88))
    PALM.forEach((l, r) => {
      for (let x = 0; x < l.length; x++) if (l[x] !== ' ') put(x0 + x, top + r, l[x], Mat.Palm)
    })
    for (let y = top + PALM.length; y < total; y++) put(x0 + 6, y, (y - top) % 5 === 2 ? ')' : '|', Mat.Palm)
  }

  // ---- flowering bough reaching in from the top-left corner ----
  {
    const P = (fx: number, fy: number): [number, number] => [Math.round(cols * fx), Math.round(hz * fy)]
    const boughs: [[number, number], [number, number]][] = [
      [P(0, 0.22), P(0.06, 0.4)],
      [P(0.06, 0.4), P(0.115, 0.52)],
      [P(0.115, 0.52), P(0.16, 0.7)],
      [P(0.06, 0.4), P(0.1, 0.2)],
      [P(0.115, 0.52), P(0.15, 0.36)],
      [P(0, 0.12), P(0.045, 0.06)],
    ]
    for (const [a, b] of boughs) line(a[0], a[1], b[0], b[1], Mat.Branch)
    for (const [, [bx, by]] of boughs)
      for (let k = 0; k < 3; k++) {
        const cx = bx + Math.round((rnd() - 0.5) * 9 * kx)
        const cy = by + Math.round((rnd() - 0.5) * 3)
        const rx = (3 + rnd() * 4) * kx
        const ry = 1.2 + rnd() * 1.4
        for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
          for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
            const dd = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
            if (dd < 1 && rnd() < 0.85 - dd * 0.5 && y < hz - 4) put(x, y, '*@o%&*'[(rnd() * 6) | 0], Mat.Leaf)
          }
      }
  }

  // ---- how the sea catches every lamp: a streak below each light, longer towards the viewer ----
  const glow = new Float32Array(n)
  for (const l of lights) {
    if (l.kind === 2) continue
    const reach = 2 + dRow[Math.min(total - 1, l.y)] * 16
    for (let k = 1; k <= reach; k++) {
      const y = l.y + k
      if (y >= total) break
      const w = (l.kind === 4 ? 0.55 : 0.85) * (1 - k / (reach + 1)) ** 1.3
      for (let dx = -1; dx <= 1; dx++) {
        const i = y * cols + l.x + dx
        if (l.x + dx >= 0 && l.x + dx < cols && reg[i] === Reg.Water && !mat[i]) glow[i] = Math.min(1, glow[i] + (dx ? w * 0.3 : w))
      }
    }
  }

  return {
    cols, rows: total, hz, ch, mat, solid, depth, seed, reg, dRow, lights, glow, bid, boats, prom, flag,
    path: { x: px, y: py, hw: phw, s: ps },
    roadIdx: Int32Array.from(roadIdx),
    roadLat: Float32Array.from(roadLat),
    roadS: Float32Array.from(roadS),
    roadHw: Float32Array.from(roadHw),
    spray: Int32Array.from(spray),
  }
}

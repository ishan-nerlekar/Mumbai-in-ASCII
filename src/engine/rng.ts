// Deterministic randomness: the city must be identical in every season and on every load.

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Stateless 2D integer hash -> [0, 1). */
export function hash2(x: number, y: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const lattice = new Float32Array(65536)
{
  const r = mulberry32(7)
  for (let i = 0; i < 65536; i++) lattice[i] = r()
}

/** Smooth 2D value noise in [0, 1), tiling every 256 units. Drives clouds and water. */
export function vnoise(x: number, y: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const fx = x - xi
  const fy = y - yi
  const u = fx * fx * (3 - 2 * fx)
  const v = fy * fy * (3 - 2 * fy)
  const x0 = xi & 255
  const x1 = (xi + 1) & 255
  const y0 = (yi & 255) << 8
  const y1 = ((yi + 1) & 255) << 8
  const a = lattice[y0 | x0]
  const b = lattice[y0 | x1]
  const c = lattice[y1 | x0]
  const d = lattice[y1 | x1]
  return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v
}

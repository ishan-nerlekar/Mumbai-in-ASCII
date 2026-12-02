// Seasonal visual parameters. Geometry never appears here: a season only decides
// how the one shared city is lit, weathered and reflected.

export interface Season {
  id: 'spring' | 'monsoon' | 'autumn' | 'winter'
  name: string
  time: string
  temp: string
  /** Label colour. */
  accent: string

  /** Sky ink: zenith, mid-sky, horizon. */
  sky: [string, string, string]
  /** Clear-sky glyph weight (0..1) at the zenith and at the horizon. */
  skyLum: [number, number]
  /** How much of each cell's ink bleeds into its background (the glow behind the glyphs). */
  bleed: number
  /** Sky / cloud glyph ramp, light to heavy. */
  ramp: string
  cloud: {
    /** Noise threshold: lower = more sky covered. */
    cover: number
    soft: number
    /** Noise scale per column / per row: small sx with large sy gives long streaks. */
    sx: number
    sy: number
    speed: number
    /** How far the cover swells and thins over time. */
    gather: number
    lit: string
    dark: string
    lum: [number, number]
  }
  orb?: { kind: 'sun' | 'lowsun' | 'moon'; x: number; y: number; r: number; col: string; glow: number; fall: number; glowCol: string }
  /** Stars per 1000 sky cells. */
  stars: number

  /** Fill behind solid structures (silhouette colour). */
  shade: string
  wall: string
  win: string
  lit: string
  /** Fraction of windows that are lit. */
  litFrac: number
  gate: string
  palm: string
  /** The bough: leaf / blossom colour and how much of it is in leaf (0 bare .. 1 full). */
  leaf: string
  leafShow: number
  tower: string
  cable: string
  deck: string
  shore: string
  /** 0..1: how prominent lamps, beacons and their reflections are. */
  lamp: number

  water: [string, string]
  waterLum: number
  /** 0 calm .. 1 storm. */
  turb: number
  /** Wave drift speed multiplier. */
  wave: number
  /** Sun / moon path on the sea. */
  glint?: { col: string; w: number; k: number }

  rain: number
  rainCol: string
  lightning: boolean
  /** Drifting petals / leaves. */
  drift?: { n: number; col: string; vx: number; vy: number }
  birds: number
  birdCol: string
  boat: string
  /** Low cloud swallowing the tops of the far towers (0..1). */
  fog: number
  /** Waves breaking over the sea wall along Marine Drive (0..1). */
  spray: number
  /** Fireworks over the bay (0 none .. 1 frequent). */
  fireworks: number
}

/** Calendar order — the order the single scene phases through. */
export const SEASONS: Season[] = [
  {
    id: 'spring',
    name: 'SPRING / SUMMER',
    time: '12:00 PM',
    temp: '32°C',
    accent: '#F4C86A',
    sky: ['#4FA6DA', '#8FD0E6', '#F8E8B8'],
    skyLum: [0.34, 0.54],
    bleed: 0.46,
    ramp: " ..':-=+*#%@",
    cloud: { cover: 0.57, soft: 0.13, sx: 0.034, sy: 0.13, speed: 0.04, gather: 0.05, lit: '#FFF8E4', dark: '#9DB6C8', lum: [0.55, 1] },
    orb: { kind: 'sun', x: 0.76, y: 0.36, r: 3, col: '#FFD35A', glow: 0.6, fall: 0.22, glowCol: '#FFE9A8' },
    stars: 0,
    shade: '#12181B',
    wall: '#FFF6DC',
    win: '#E8DEC0',
    lit: '#FFE2A0',
    litFrac: 0,
    gate: '#F0C464',
    palm: '#86C283',
    leaf: '#F0563C',
    leafShow: 1,
    tower: '#FFFAEC',
    cable: '#E4DCC6',
    deck: '#F0E6CC',
    shore: '#EFE6CA',
    lamp: 0,
    water: ['#A9DEDE', '#3F93A6'],
    waterLum: 0.78,
    turb: 0.12,
    wave: 1,
    glint: { col: '#FFEDB0', w: 5, k: 0.5 },
    rain: 0,
    rainCol: '#FFFFFF',
    lightning: false,
    drift: { n: 40, col: '#F47A5C', vx: 2.4, vy: 0.9 },
    birds: 6,
    birdCol: '#F0E6CC',
    boat: '#FFF6E0',
    fog: 0,
    spray: 0,
    fireworks: 0,
  },
  {
    id: 'monsoon',
    name: 'MONSOON',
    time: '7:00 PM',
    temp: '26°C',
    accent: '#7FC1EA',
    sky: ['#34547E', '#4670A0', '#6E9FCC'],
    skyLum: [0.16, 0.32],
    bleed: 0.22,
    ramp: ' .:;=+x%#@',
    cloud: { cover: 0.4, soft: 0.17, sx: 0.026, sy: 0.1, speed: 0.1, gather: 0.06, lit: '#B4D4F4', dark: '#2C4A74', lum: [0.36, 0.88] },
    stars: 0,
    shade: '#050A12',
    wall: '#5EA9DA',
    win: '#3F7FB0',
    lit: '#F6C879',
    litFrac: 0.4,
    gate: '#7FCEF4',
    palm: '#3F9FA8',
    leaf: '#46B090',
    leafShow: 0.9,
    tower: '#B4F0FF',
    cable: '#6CC0EA',
    deck: '#90D8F4',
    shore: '#6CB4E0',
    lamp: 0.75,
    water: ['#5A9ED4', '#1F4F82'],
    waterLum: 0.74,
    turb: 0.55,
    wave: 2.6,
    rain: 1,
    rainCol: '#9CD0F4',
    lightning: true,
    birds: 2,
    birdCol: '#7FB4DA',
    boat: '#9CDCF8',
    fog: 0.55,
    spray: 1,
    fireworks: 0,
  },
  {
    id: 'autumn',
    name: 'AUTUMN / POST-MONSOON',
    time: '6:30 PM',
    temp: '29°C',
    accent: '#F0A458',
    sky: ['#7A2C24', '#DA662A', '#FFB85C'],
    skyLum: [0.3, 0.64],
    bleed: 0.42,
    ramp: ' .--~==+#',
    cloud: { cover: 0.5, soft: 0.15, sx: 0.014, sy: 0.26, speed: 0.035, gather: 0.05, lit: '#FFDCA4', dark: '#8C3840', lum: [0.34, 0.92] },
    orb: { kind: 'lowsun', x: 0.885, y: 0, r: 5.5, col: '#FFE28C', glow: 0.75, fall: 0.2, glowCol: '#FFC060' },
    stars: 0,
    shade: '#1A0A05',
    wall: '#B8683A',
    win: '#864A24',
    lit: '#FFCC78',
    litFrac: 0.34,
    gate: '#F6BA64',
    palm: '#2E140A',
    leaf: '#E8903C',
    leafShow: 0.55,
    tower: '#F6C070',
    cable: '#F4B86C',
    deck: '#F09A50',
    shore: '#F09A50',
    lamp: 0.6,
    water: ['#F4A050', '#8A3E1E'],
    waterLum: 0.78,
    turb: 0.2,
    wave: 1.2,
    glint: { col: '#FFDC90', w: 9, k: 0.8 },
    rain: 0,
    rainCol: '#FFFFFF',
    lightning: false,
    drift: { n: 24, col: '#F0984A', vx: 1.6, vy: 1.1 },
    birds: 5,
    birdCol: '#2E140A',
    boat: '#F0A868',
    fog: 0,
    spray: 0.15,
    fireworks: 1,
  },
  {
    id: 'winter',
    name: 'WINTER',
    time: '9:00 PM',
    temp: '18°C',
    accent: '#8CC4EC',
    sky: ['#2A426E', '#34568A', '#4C7AB2'],
    skyLum: [0.12, 0.3],
    bleed: 0.16,
    ramp: " ..':-=+*#",
    cloud: { cover: 0.63, soft: 0.1, sx: 0.02, sy: 0.17, speed: 0.022, gather: 0.04, lit: '#A4BCDC', dark: '#3A5684', lum: [0.24, 0.62] },
    orb: { kind: 'moon', x: 0.94, y: 0.24, r: 2.6, col: '#EEF2F8', glow: 0.5, fall: 0.45, glowCol: '#B8CCE8' },
    stars: 14,
    shade: '#04060A',
    wall: '#7C96BA',
    win: '#52698C',
    lit: '#F8CB7C',
    litFrac: 0.62,
    gate: '#F6C474',
    palm: '#5F8F7A',
    leaf: '#7C90AC',
    leafShow: 0.12,
    tower: '#E6EDF6',
    cable: '#98ACC8',
    deck: '#C0CCDC',
    shore: '#8CA4C6',
    lamp: 1,
    water: ['#4C88C2', '#1C3F66'],
    waterLum: 0.62,
    turb: 0.05,
    wave: 0.5,
    glint: { col: '#DCE6F4', w: 4, k: 0.7 },
    rain: 0,
    rainCol: '#FFFFFF',
    lightning: false,
    birds: 3,
    birdCol: '#C0CCDC',
    boat: '#CCD8E8',
    fog: 0.15,
    spray: 0,
    fireworks: 0.3,
  },
]

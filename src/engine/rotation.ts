// Seasonal phase controller: one scene, four seasons in calendar order
// (spring/summer -> monsoon -> autumn -> winter -> ...).
// Pure and time-driven (no timers), so a delayed frame or a backgrounded tab
// lands on the season that elapsed time says it should.

export const DEFAULT_STEP_SEC = 14

export interface Rotation {
  /** Auto clock in seasons (advances 1 per stepSec). Kept >= 0. */
  phase: number
  /** Rendered position: floor = season, fraction = how far it has phased into the next. */
  pos: number
  /** Season to settle on in manual mode. */
  target: number
  auto: boolean
  paused: boolean
  stepSec: number
}

export function createRotation(): Rotation {
  return { phase: 0, pos: 0, target: 0, auto: true, paused: false, stepSec: DEFAULT_STEP_SEC }
}

/** The phase between two seasons is slow on purpose: 70% of each step, so the
 *  scene spends most of its time imperceptibly on its way somewhere. */
export function transitionSec(stepSec: number): number {
  return Math.max(0.8, Math.min(30, stepSec * 0.7))
}

/** Half a transition, in phase units. */
function half(r: Rotation): number {
  return transitionSec(r.stepSec) / 2 / r.stepSec
}

/** Where the auto clock says the rendered position should be: holds on each
 *  season, with the phase centred on every step boundary. */
function autoPos(r: Rotation): number {
  const h = half(r)
  const n = Math.floor(r.phase)
  const f = r.phase - n
  if (f >= 1 - h) return n + (f - (1 - h)) / (2 * h)
  if (f < h) return Math.max(0, n - 0.5 + f / (2 * h)) // max: nothing to phase from at t=0
  return n
}

export function advance(r: Rotation, dtSec: number): void {
  if (r.auto && !r.paused) r.phase += dtSec / r.stepSec
  const want = r.auto ? autoPos(r) : r.target
  const d = want - r.pos
  if (Math.abs(d) > 3) {
    r.pos = want // long gap (tab was hidden): land on the right season, don't spin through the year
    return
  }
  // The auto clock already moves slowly, so this limit only bites on a manual step or jump:
  // those dissolve over about 3 s instead of the full unhurried phase.
  const max = (Math.max(1, Math.abs(d)) * 1.25 * dtSec) / Math.min(3.75, transitionSec(r.stepSec))
  r.pos += Math.max(-max, Math.min(max, d))
}

function settle(r: Rotation, next: number): void {
  if (next < 0) {
    next += 4
    r.pos += 4
  }
  r.target = next
  r.phase = next + half(r) // in auto, the hold on the new season starts now
}

/** Move one season forward (+1) or back (-1). */
export function step(r: Rotation, dir: 1 | -1): void {
  settle(r, Math.round(r.auto ? autoPos(r) : r.target) + dir)
}

/** Phase forward to a given season (0..3). */
export function goTo(r: Rotation, season: number): void {
  const cur = Math.round(r.auto ? autoPos(r) : r.target)
  const fwd = (((season - cur) % 4) + 4) % 4
  if (fwd) settle(r, cur + fwd)
}

export function setAuto(r: Rotation, auto: boolean): void {
  if (auto === r.auto) return
  if (auto) r.phase = r.target + half(r)
  else r.target = Math.round(r.pos)
  r.auto = auto
}

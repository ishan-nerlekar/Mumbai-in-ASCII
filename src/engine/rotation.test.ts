import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, createRotation, goTo, setAuto, step, transitionSec } from './rotation.ts'

const SEASONS = ['spring', 'monsoon', 'autumn', 'winter']
const shown = (pos: number) => SEASONS[Math.round(pos) % 4]

function run(r: ReturnType<typeof createRotation>, sec: number, fps = 60) {
  for (let i = 0; i < Math.round(sec * fps); i++) advance(r, 1 / fps)
}

test('phases through the four seasons in order, one per step, and loops', () => {
  const r = createRotation()
  const s = r.stepSec
  assert.equal(shown(r.pos), 'spring')
  run(r, s / 2)
  assert.equal(r.pos, 0) // mid-hold: nothing phasing
  for (const want of ['monsoon', 'autumn', 'winter', 'spring']) {
    run(r, s)
    assert.equal(r.pos, Math.round(r.pos)) // settled
    assert.equal(shown(r.pos), want)
  }
})

test('the phase is centred on the step boundary', () => {
  const r = createRotation()
  run(r, r.stepSec)
  assert.ok(Math.abs(r.pos - 0.5) < 0.05, `pos at boundary was ${r.pos}`)
  assert.ok(transitionSec(r.stepSec) < r.stepSec)
})

test('one late frame lands on the season elapsed time dictates', () => {
  const r = createRotation()
  advance(r, r.stepSec * 7.5)
  assert.equal(r.pos, 7)
})

test('pause holds, manual steps and jumps, auto resumes the cycle', () => {
  const r = createRotation()
  const s = r.stepSec
  r.paused = true
  run(r, s * 3)
  assert.equal(r.pos, 0)
  r.paused = false
  setAuto(r, false)
  step(r, 1)
  run(r, s * 3) // manual never advances by itself
  assert.equal(r.pos, 1)
  step(r, -1)
  step(r, -1) // wraps below zero
  run(r, s)
  assert.equal(shown(r.pos), 'winter')
  goTo(r, 1)
  run(r, s)
  assert.equal(shown(r.pos), 'monsoon')
  setAuto(r, true)
  run(r, s / 2)
  assert.equal(shown(r.pos), 'monsoon')
  run(r, s)
  assert.equal(shown(r.pos), 'autumn')
})

test('step duration is adjustable mid-run without jumping season', () => {
  const r = createRotation()
  run(r, r.stepSec * 1.5)
  r.stepSec = 4
  advance(r, 1 / 60)
  assert.equal(Math.round(r.pos), 1)
  run(r, 4)
  assert.equal(Math.round(r.pos), 2)
})

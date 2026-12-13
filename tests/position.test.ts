import assert from 'node:assert/strict'
import test from 'node:test'
import { jambs, engraving } from '../src/instrument/jambs.ts'
import { links } from '../src/instrument/action.ts'
import { stops, boxes } from '../src/instrument/spec.ts'
import { aisle, canStand, walkHeight, walkStep, stallsLevel } from '../src/view/walk.ts'
import { stageLevel } from '../src/view/scale.ts'

test('all 172 distinct drawknobs have physical positions and engraved legends', () => {
  const ids = jambs.flatMap((j) => j.actions)
  const expected = [
    ...stops.map((s) => 'stop:' + s.number),
    ...links.map((l) => 'link:' + l),
    ...boxes.map((b) => 'trem:' + b),
  ]
  assert.deepEqual([...ids].sort(), expected.sort())
  assert.equal(new Set(ids).size, 172)
  assert.deepEqual(engraving('link:Orchestral −'), ['SUB OCTAVE'])
  assert.ok(engraving('stop:21').includes('10.12.15.17'))
  assert.equal(jambs[7].name, 'GREAT FIRST')
  assert.ok(jambs[7].actions.includes('stop:69'))
  assert.ok(jambs[6].actions.includes('stop:71'))
})
test('a continuous walking path connects the bench, stage, staircase, and both aisles', () => {
  assert.equal(canStand(0, 5), false)
  for (let z = 5.4; z < 18.9; z += 0.02) assert.ok(canStand(0, z), 'z=' + z)
  for (const side of [-1, 1]) {
    for (let x = 0; x < aisle; x += 0.02) for (const z of [18.2, 43.1]) assert.ok(canStand(x * side, z))
    for (let z = 18.2; z < 43.1; z += 0.02) assert.ok(canStand(aisle * side, z))
  }
  assert.equal(walkHeight(6), stageLevel)
  assert.ok(Math.abs(walkHeight(14.4) - stageLevel + 1.33) < 1e-8)
  assert.ok(Math.abs(walkHeight(10.2) - stageLevel + 0.665) < 1e-8)
  assert.equal(canStand(0, 22), false)
  assert.ok(Math.abs(walkHeight(22) - stallsLevel) < 1e-8)
  assert.equal(canStand(1.5, 22), false)
  const step = walkStep(aisle + 0.62, 22, 0, -1, 1, 0.05)
  assert.equal(step.x, aisle + 0.62)
  assert.ok(step.z > 22)
})

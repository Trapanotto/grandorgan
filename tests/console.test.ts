import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { applyPiston, pistonRow, combinations } from '../src/instrument/pistons.ts'
import { registration } from '../src/instrument/action.ts'
import { manuals, stop } from '../src/instrument/spec.ts'
import { scorePage, duration } from '../src/instrument/toccata.ts'
import {
  atDesk,
  consoleViews,
  initialView,
  playerEye,
  playerField,
  playerPitch,
} from '../src/view/positions.ts'
import { consoleCentre, consoleWidth, deskScale, deskRise, stageLevel } from '../src/view/scale.ts'

test('first person starts within reach of all four manuals with both jambs in view', () => {
  assert.equal(initialView, 'player')
  assert.ok(atDesk(initialView))
  assert.equal(consoleViews[1], 'right')
  assert.equal(consoleViews.at(-1), 'left')
  for (const aspect of [1.2, 1.6, 2.3, 2.85, 3.3]) {
    const camera = new PerspectiveCamera(playerField(aspect), aspect, 0.035, 130)
    camera.position.set(...playerEye)
    camera.rotation.set(playerPitch, 0, 0, 'YXZ')
    camera.updateMatrixWorld()
    for (let m = 0; m < 4; m++) {
      const y = stageLevel + (deskRise + 1.25) * deskScale + m * 0.0635
      const z = consoleCentre + (0.56 - 0.249 * m) * deskScale
      for (const edge of [-1, 1])
        for (const end of [-1, 1]) {
          const key = new Vector3((edge * consoleWidth) / 2, y, z + end * 0.1775 * deskScale).project(camera)
          assert.ok(Math.abs(key.x) < 0.98 && key.y < 0.95 && key.y > -0.62)
        }
    }
    for (const side of [-1, 1]) {
      const knob = new Vector3(side * 0.795, 1.41, 3.95).project(camera)
      assert.ok(Math.abs(knob.x) < 1 && Math.abs(knob.y) < 1)
    }
    assert.ok(playerField(aspect, 2) < camera.fov)
  }
})
test('each combination belongs to its division and uses its saved stops in isolation', () => {
  for (const manual of manuals)
    for (const p of pistonRow(manual)) {
      const selected = p.slot ? combinations[p.division]![p.slot - 1] : p.fixed
      if (!selected) continue
      assert.ok(selected.length > 0)
      for (const n of selected) assert.equal(stop(n).division, p.division)
    }
  const original = registration([9, 38, 69, 75, 98], ['Swell-Great'], ['Swell'])
  const first = pistonRow('Great')[0]
  const changed = applyPiston(original, first, registration([11, 71, 79, 122]))
  assert.deepEqual(changed.stops, [9, 38, 98, 71, 79])
  assert.deepEqual(changed.links, original.links)
  assert.deepEqual(changed.trem, original.trem)
  assert.deepEqual(applyPiston(original, first, registration([])).stops, [9, 38, 98])
  assert.deepEqual(applyPiston(registration([37, 52, 69]), pistonRow('Choir').at(-1)!).stops, [69])
})
test('score follows the performed timing including backwards seeks and final page', () => {
  assert.deepEqual(
    [0, 127.63, 127.64, 184, 242.65, 360, 415, 499.31, 499.32, duration, 0].map(scorePage),
    [1, 1, 3, 3, 5, 7, 9, 9, 10, 10, 1],
  )
})

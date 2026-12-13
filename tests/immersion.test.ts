import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from 'three'
import { Builder } from '../src/view/builder.ts'
import { canopy } from '../src/view/ceiling.ts'
import { hall, caseScale } from '../src/view/scale.ts'
import { allocate } from '../src/view/performer.ts'
import { passageStep } from '../src/view/walk.ts'
import { works } from '../src/instrument/concert.ts'
import { stops } from '../src/instrument/spec.ts'
import { rackLayout } from '../src/instrument/ranks.ts'
import type { Key } from '../src/instrument/action.ts'

test('all 85 reflectors remain round and no bridge drop intersects a reflector', () => {
  const b = new Builder()
  canopy(b)
  const scale = new Vector3(hall.width / 58, caseScale.y, hall.length / 58)
  const discs = b.batches.get('reflector:6')!.map(({ pose }) => {
    const position = new Vector3().setFromMatrixPosition(pose).multiply(scale)
    const diameter = new Vector3().setFromMatrixColumn(pose, 0).multiply(scale).length()
    const other = new Vector3().setFromMatrixColumn(pose, 2).multiply(scale).length()
    assert.ok(Math.abs(diameter - other) < 0.02)
    return { position, diameter }
  })
  assert.equal(discs.length, 85)
  const wires = b.batches
    .get('round:0')!
    .filter(({ pose }) => Math.abs(new Vector3().setFromMatrixColumn(pose, 0).length() - 0.049) < 0.00001)
  assert.equal(wires.length, 17)
  for (const { pose } of wires) {
    const p = new Vector3().setFromMatrixPosition(pose).multiply(scale)
    for (const { position: q, diameter } of discs)
      assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > diameter / 2 + 0.05)
  }
})
test('held notes keep their hand and finger across the three complete scores', () => {
  for (const work of works) {
    let slots = new Map<Key, number>()
    for (const frame of work.score) {
      const next = allocate(frame.keys, slots, work.manual !== 'Great')
      assert.equal(new Set(next.values()).size, frame.keys.filter((k) => k.manual !== 'Pedal').length)
      for (const [key, finger] of slots) if (next.has(key)) assert.equal(next.get(key), finger)
      slots = next
    }
  }
})
test('all modelled ranks fit the service passage and use the sounding pipe addresses', () => {
  let count = 0
  const ids = new Set()
  for (const stop of stops.filter((s) => s.feet && !s.source)) {
    for (let i = 0; i < Math.max(1, stop.intervals.length); i++) {
      const { width, positions } = rackLayout(stop.number, i)
      assert.ok(width < 15.7 && positions.length <= 68)
      for (const p of positions) {
        assert.ok(p.length < 12.35 && Math.abs(p.x) < 7.57)
        ids.add(p.pipe.id)
        count++
      }
    }
  }
  assert.equal(ids.size, count)
  assert.equal(count, 9999)
  let p = { x: 0, y: 1.56, z: 1 }
  for (let n = 0; n < 400; n++) p = passageStep(p.x, p.z, 0, 1, 1, 0.04)
  assert.equal(p.z, 0.65)
  assert.equal(p.x, 7.57)
  for (let n = 0; n < 400; n++) p = passageStep(p.x, p.z, 0, -1, -1, 0.04)
  assert.equal(p.z, 1.72)
  assert.equal(p.x, -7.57)
})

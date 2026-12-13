import assert from 'node:assert/strict'
import test from 'node:test'
import { Action, registration, resolve, links, presets } from '../src/instrument/action.ts'
import { stops, home, highKey, manuals } from '../src/instrument/spec.ts'
import { band, colours } from '../src/sound/voicing.ts'
import { mapping } from '../src/ui/keyboard.ts'

test('each stop sounds across its compass, with a unique number and a voiced source', () => {
  assert.equal(stops.length, 147)
  assert.equal(stops.filter((s) => s.source).length, 15)
  assert.equal(stops.filter((s) => !s.feet).length, 3)
  for (const [i, s] of stops.entries()) {
    assert.equal(s.number, i + 1)
    const manual = home[s.division]
    for (let midi = 36; midi <= highKey(manual); midi++) {
      const pipes = resolve(registration([s.number]), [{ manual, midi }])
      assert.ok(pipes.size > 0, s.name)
      for (const p of pipes.values()) {
        assert.ok(p.hz > 0 && band(p.hz) < 30, s.name)
        assert.ok(p.percussion || colours[p.tone])
      }
    }
  }
  for (const reg of presets) {
    for (const id of reg.links) assert.ok(links.includes(id))
    for (const manual of manuals) assert.ok(resolve(reg, [{ manual, midi: 60 }]).size > 0)
  }
})
test('sharing a borrowed pipe and changing a drawstop do not retrigger speech', () => {
  const a = new Action()
  a.reg = registration([4, 64])
  const { start } = a.play('keyboard', { manual: 'Great', midi: 40 })
  assert.equal(start.length, 1)
  assert.deepEqual(a.play('mouse', { manual: 'Pedal', midi: 40 }), { start: [], release: [] })
  a.reg.stops = [4]
  assert.deepEqual(a.update(), { start: [], release: [] })
  assert.deepEqual(a.play('keyboard').release, [])
  assert.deepEqual(a.play('mouse').release, [start[0].id])
})
test('resultant bass uses two existing pipes, never an artificial 64-foot wave', () => {
  const p = resolve(registration([1, 2]), [{ manual: 'Pedal', midi: 36 }])
  assert.deepEqual(
    [...p.values()].map((x) => [x.number, x.key]),
    [
      [7, 24],
      [7, 31],
    ],
  )
})
test('transfer, octave, unison off, mixture breaks and celeste start', () => {
  const count = (ns: number[], routes: string[], midi: number) =>
    resolve(registration(ns, routes), [{ manual: 'Choir', midi }]).size
  assert.equal(count([69, 71], ['Great II-Choir'], 60), 1)
  assert.equal(count([53], [], 47), 1)
  assert.equal(count([53], [], 48), 2)
  assert.equal(count([53], ['Orchestral off', 'Orchestral +'], 96), 0)
  assert.equal(count([45], [], 96), 3)
  // Two pitches for the 8', one for the 2', five for the mixture.
  assert.equal(count([98, 108, 110], ['Swell-Choir', 'Swell +'], 60), 8)
  assert.equal(count([69], [], 60), 0)
})
test('PC key range stays within manual and pedal compasses', () => {
  assert.equal(mapping(4, 'Great').get('KeyA'), 60)
  assert.deepEqual(
    [...'ASDFGHJKL'].map((key) => mapping(4, 'Great').get('Key' + key)),
    [60, 62, 64, 65, 67, 69, 71, 72, 74],
  )
  for (const manual of manuals) {
    assert.equal(mapping(2, manual).get('KeyA'), 36)
    for (const key of mapping(manual === 'Pedal' ? 4 : 6, manual).values()) assert.ok(key <= highKey(manual))
  }
})

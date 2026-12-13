import test from 'node:test'
import assert from 'node:assert/strict'
import { hall, organ, deskScale, consoleWidth } from '../src/view/scale.ts'
import { highKey, manuals, stops, stop } from '../src/instrument/spec.ts'
import { registration, resolve, pipeAt } from '../src/instrument/action.ts'
import { dimensions } from '../src/instrument/dimensions.ts'

test('the model uses metre coordinates and a standard five-octave span', () => {
  const round = (n: number) => Number(n.toFixed(4))
  assert.equal(round(hall.length), 66.7512)
  assert.equal(round(hall.width), 56.388)
  assert.equal(round(organ.width), 19.812)
  assert.equal(round(organ.height), 21.336)
  assert.equal(round(organ.depth), 12.192)
  assert.equal(round(36 * 0.057 * deskScale), round(consoleWidth))
})
test('an octave halves the open speaking length, stopped pipes are shorter', () => {
  const c = dimensions(pipeAt(stop(69), 36, 0)!)
  const octave = dimensions(pipeAt(stop(69), 48, 0)!)
  const gedackt = dimensions(pipeAt(stop(38), 36, 0)!)
  assert.ok(Math.abs(c.length - 2.622) < 0.01)
  assert.ok(Math.abs(c.diameter - 0.1555) < 0.001)
  assert.equal(c.length, 2 * octave.length)
  assert.equal(c.length, 2 * gedackt.length)
})
test('the set of addressable pipes counts extensions once across all manuals', () => {
  const keys = manuals.flatMap((manual) =>
    Array.from({ length: highKey(manual) - 35 }, (_, i) => ({ manual, midi: i + 36 })),
  )
  const pipes = resolve(registration(stops.map((s) => s.number)), keys)
  assert.equal([...pipes.values()].filter((p) => !p.percussion).length, 9999)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { Perspective, paths } from '../src/sound/listener.ts'
import { Engine } from '../src/sound/engine.ts'
import { registration, resolve } from '../src/instrument/action.ts'
import { makeBank } from '../src/sound/voicing.ts'
const desk = { x: 0, y: 1.56, z: 4.7, yaw: 0 }
const rate = 48000

test('direct sound, off-axis balance and early returns depend on the listening position', () => {
  const near = paths(desk),
    far = paths({ ...desk, z: 52 })
  assert.equal(near.direct, 0)
  assert.ok(far.direct > 0.12 && far.direct < 0.135 && far.left < near.left && far.roomGain > near.roomGain)
  assert.ok(far.early[8] < near.early[8] && far.early[4] !== near.early[4])
  const side = paths({ ...desk, x: 12 }),
    reverse = paths({ ...desk, x: 12, yaw: Math.PI })
  assert.ok(side.left > side.right && reverse.right > reverse.left)
  const p = new Perspective(rate)
  p.set({ ...desk, z: 52 })
  const l = new Float32Array(9000),
    r = new Float32Array(9000)
  l[0] = r[0] = 1
  p.process(l, r, 0)
  assert.equal(
    p.directL.findIndex((x) => x > 0),
    Math.floor(far.direct * rate),
  )
  p.set({ ...desk, z: 155 })
  p.process(l, r, 0.5)
  assert.ok(p.directL.every(Number.isFinite) && p.directR.every(Number.isFinite))
})

test('walking produces continuous travel time without a cancellation dip', () => {
  const p = new Perspective(rate)
  const l = new Float32Array(128),
    r = new Float32Array(128)
  for (let i = 0; i < 360; i++) {
    const pose = { ...desk, z: 16 + (2.2 * i * l.length) / rate }
    if (i % 12 === 0) p.set(pose)
    for (let j = 0; j < 128; j++) l[j] = r[j] = Math.sin(((i * 128 + j) * Math.PI) / 12)
    p.process(l, r, 0)
    if (i > 30) {
      const rms = Math.sqrt(p.directL.reduce((acc, x) => acc + x * x, 0) / l.length)
      assert.ok(rms > paths(pose).left * 0.64 && rms < paths(pose).left * 0.75)
    }
  }
})
test('bells hold strike pitch through tuning changes and panic clears the propagation buffers', () => {
  const bank = makeBank(rate),
    control = registration([137])
  const start = [...resolve(control, [{ manual: 'Solo', midi: 60 }]).values()]
  assert.ok(start.length)
  const bell = (concert: number) => {
    const e = new Engine(rate, bank),
      mix = { room: 0.5, concert: 440, volume: 0.8 }
    const l = new Float32Array(128),
      r = new Float32Array(128)
    e.listen({ ...desk, z: 32 })
    e.send({ control, mix, change: { start, release: [] } })
    for (let i = 0; i < 64; i++) e.render(l, r)
    e.send({ control, mix: { ...mix, concert }, change: { start: [], release: [] } })
    for (let i = 0; i < 60; i++) e.render(l, r)
    const out = l.slice()
    assert.ok(out.some((x) => Math.abs(x) > 0.001))
    e.send('panic')
    for (let i = 0; i < 200; i++) {
      e.render(l, r)
      assert.ok(l.every((x) => x === 0) && r.every((x) => x === 0))
    }
    return out
  }
  assert.deepEqual(bell(440), bell(453))
})

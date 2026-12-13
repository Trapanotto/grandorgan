import assert from 'node:assert/strict'
import test from 'node:test'
import { registration, presets, resolve } from '../src/instrument/action.ts'
import { Engine } from '../src/sound/engine.ts'
import { makeBank } from '../src/sound/voicing.ts'
import { divisions } from '../src/instrument/spec.ts'
const rate = 48000,
  bank = makeBank(rate)
const mix = { concert: 440, volume: 1, room: 0.38 }
function instance(reg = registration([69]), notes = [60]) {
  const engine = new Engine(rate, bank)
  const start = Array.from(
    resolve(
      reg,
      notes.map((midi) => ({ manual: reg.stops.includes(137) ? 'Solo' : 'Great', midi })),
    ).values(),
  )
  const startAll = () => engine.send({ change: { start, release: [] }, control: reg, mix })
  const off = () => engine.send({ change: { start: [], release: start.map((p) => p.id) }, control: reg, mix })
  function render(seconds: number) {
    const output = new Float32Array(128 * Math.ceil((seconds * rate) / 128))
    const l = new Float32Array(128),
      r = new Float32Array(128)
    for (let i = 0; i < output.length; i += 128) {
      engine.render(l, r)
      output.set(l, i)
    }
    return output
  }
  startAll()
  return { engine, render, startAll, off }
}
test('a short pulse still opens the valve after the action delay', () => {
  const { render, off, engine } = instance()
  off()
  assert.ok(render(0.06).some((x) => Math.abs(x) > 0.003))
  render(0.5)
  assert.equal(engine.voices.size, 0)
})
test('tutti holds headroom, consumes wind and recovers at rest', () => {
  const { render, off, engine } = instance(presets[5], [48, 51, 55, 60, 63, 65, 67, 72, 75, 79])
  const data = render(0.42)
  assert.ok(data.every((x) => Math.abs(x) <= 0.981))
  assert.ok(data.filter((x) => Math.abs(x) > 0.95).length / data.length < 0.01)
  assert.ok(engine.wind.trunk.pressure < 0.99)
  assert.ok(engine.wind.pressure[divisions.indexOf('Great')] < engine.wind.trunk.pressure)
  off()
  render(2)
  assert.ok(Math.abs(engine.wind.trunk.pressure - 1) < 0.0001)
  assert.equal(engine.voices.size, 0)
})
test('repeated bell strikes decay independently and panic clears the wet return', () => {
  const { render, startAll, off, engine } = instance(registration([137]))
  render(0.2)
  off()
  startAll()
  assert.equal(engine.ringing.length, 1)
  assert.ok(render(0.1).some((x) => Math.abs(x) > 0.01))
  engine.send('panic')
  assert.ok(render(0.2).every((x) => x === 0))
})
test('independent A4 has a stable fundamental', () => {
  const { render } = instance(registration([75]), [69])
  render(0.28)
  const pcm = render(0.5)
  const magnitude = (hz: number) => {
    let x = 0,
      y = 0
    for (let i = 0; i < pcm.length; i++) {
      x += pcm[i] * Math.sin((2 * Math.PI * hz * i) / rate)
      y += pcm[i] * Math.cos((2 * Math.PI * hz * i) / rate)
    }
    return Math.hypot(x, y) / pcm.length
  }
  assert.ok(magnitude(440) > 0.009)
  assert.ok(magnitude(440) > magnitude(446) * 5)
})
test('live speech follows tuning and the valve closes before its release tail', () => {
  const { engine, render, off } = instance(registration([79]))
  engine.mix = { ...mix, concert: 415 }
  render(0.35)
  const active = Object.values(engine.telemetry().speech)[0]
  assert.ok(active.open && Math.abs(active.hz - 493.52) < 2)
  off()
  render(0.023)
  const tail = Object.values(engine.telemetry().speech)[0]
  assert.ok(!tail.open && tail.level > 0)
})
test('percussion creates no pipe or wind telemetry', () => {
  const { engine, render } = instance(registration([137]))
  render(0.3)
  const stats = engine.telemetry()
  assert.deepEqual(stats.speech, {})
  assert.equal(stats.trunk, 1)
  assert.ok(stats.load.every((value) => value === 0))
})

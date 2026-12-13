import assert from 'node:assert/strict'
import test from 'node:test'
import { Room, acoustics } from '../src/sound/room.ts'

function impulse(rate: number, profile: typeof acoustics.hall) {
  const room = new Room(rate)
  const l = new Float32Array(128),
    r = new Float32Array(128)
  let ll = 0,
    lr = 0,
    rr = 0
  const energy = new Float64Array(7)
  for (let i = 0; i < rate * 7; i += 128) {
    l.fill(0)
    r.fill(0)
    if (!i) l[0] = r[0] = 1
    room.apply(l, r, profile.room, profile.decay)
    for (let j = 0; j < l.length; j++) {
      const s = (i + j) / rate
      if (s < 0.25 || s >= 7) continue
      ll += l[j] ** 2
      rr += r[j] ** 2
      lr += l[j] * r[j]
      energy[Math.floor(s)] += l[j] ** 2 + r[j] ** 2
    }
  }
  return { correlation: lr / Math.sqrt(ll * rr), decay: -240 / (10 * Math.log10(energy[5] / energy[1])) }
}
test('stereo tail decorrelates a centred impulse at both common sample rates', () => {
  for (const rate of [44100, 48000]) {
    const hall = impulse(rate, acoustics.hall),
      dom = impulse(rate, acoustics.cathedral)
    assert.ok(Math.abs(dom.correlation) < 0.35)
    assert.ok(Math.abs(hall.correlation) < 0.35)
    assert.ok(dom.decay > 6.7 && dom.decay < 8.1, String(dom.decay))
    assert.ok(hall.decay > 3.1 && hall.decay < 4.0, String(hall.decay))
  }
})
test('a zero reverb level preserves the direct stereo signal exactly', () => {
  const room = new Room(48000)
  const l = Float32Array.from({ length: 8192 }, (_, i) => Math.sin(0.042 * i))
  const r = Float32Array.from(l, (x) => -x)
  const copy = [l.slice(), r.slice()]
  room.apply(l, r, 0, 10)
  // Both signs of zero are digital silence.
  assert.ok(l.every((x, i) => x === copy[0][i]))
  assert.ok(r.every((x, i) => x === copy[1][i]))
})

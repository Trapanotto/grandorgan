import assert from 'node:assert/strict'
import test from 'node:test'
import { presets, registration, type Key } from '../src/instrument/action.ts'
import { highKey } from '../src/instrument/spec.ts'
import { toccata, duration, movements, movementAt } from '../src/instrument/toccata.ts'
import { acoustics } from '../src/sound/room.ts'
import { Player } from '../src/sound/player.ts'
import { Engine } from '../src/sound/engine.ts'
import { makeBank } from '../src/sound/voicing.ts'

const mix = { volume: 0.72, concert: 440, room: 0.38 }
const run = { id: 1, from: 0 }

test('complete BWV 565 opens in octaves and closes with two pedal Ds at bar 143', () => {
  assert.equal(duration, 555)
  let last = -1,
    count = 0
  let previous: Key[] = []
  const attacks = []
  for (const { at, keys } of toccata) {
    assert.ok(at > last)
    assert.equal(new Set(keys.map((k) => k.manual + k.midi)).size, keys.length)
    for (const key of keys) assert.ok(key.midi >= 36 && key.midi <= highKey(key.manual))
    const added = keys.filter((k) => !previous.includes(k))
    if (added.length) attacks.push(added.map((k) => k.midi))
    count += added.length
    last = at
    previous = keys
  }
  assert.equal(count, 3774)
  assert.deepEqual(attacks.slice(0, 5), [
    [69, 81],
    [67, 79],
    [69, 81],
    [67, 79],
    [65, 77],
  ])
  assert.deepEqual(toccata.at(-1)?.keys, [])
  assert.ok(toccata.at(-2)?.keys.some((k) => k.manual === 'Pedal' && k.midi === 38))
  assert.deepEqual(
    toccata
      .at(-2)
      ?.keys.map((k) => k.midi)
      .sort((a, b) => a - b),
    [38, 50, 53, 57, 62],
  )
})

test('calls breathe inside the room decay, with the longest pause before the fugue', () => {
  const rests = toccata.flatMap((f, i) => {
    const next = toccata[i + 1]
    return !f.keys.length && next && f.at < movements.fugue ? [next.at - f.at] : []
  })
  assert.equal(movements.fugue, 184)
  assert.ok(Math.abs(rests.at(-1)! - 3.8) < 0.001)
  assert.ok(Math.max(...rests.slice(0, -1)) < 2.5)
  // The rising chord still unfolds one valve at a time.
  const opening = toccata.filter((f) => f.at >= 22.95 && f.at < 31.4 && f.keys.length > 1)
  assert.deepEqual(
    opening.map((f) => f.keys.length),
    [2, 3, 4, 5, 6, 7],
  )
  assert.ok(opening.at(-1)!.at < 28)
})

test('the fugue enters after the release, with the theme returning in the pedal', () => {
  const starts = (from: number, to: number) =>
    toccata.filter((f) => f.at >= from && f.at < to).flatMap((f) => f.keys.map((k) => k.midi))
  assert.deepEqual(starts(180.2, movements.fugue), [])
  assert.deepEqual(starts(movements.fugue, movements.fugue + 1.5).slice(0, 7), [69, 67, 69, 65, 69, 64, 69])
  assert.deepEqual(starts(402.32, 403.5).slice(0, 6), [50, 57, 49, 57, 50, 57])
  for (const [name, at] of Object.entries(movements)) {
    assert.equal(movementAt(at), name)
    assert.ok(
      toccata.some((f) => f.keys.length && f.at >= at && f.at < at + 0.2),
      name,
    )
  }
})

test('live notes survive pause, seeking, register changes and resuming inside a chord', () => {
  const player = new Player(toccata)
  const held = new Map<string, Key>([['KeyH', { manual: 'Great', midi: 69 }]])
  const manual = { held, reg: registration([69]), mix }
  const start = player.input({ ...manual, run }, 10)
  assert.ok(start !== 'panic')
  assert.deepEqual(
    start.change.start.map((p) => p.key),
    [69, 81],
  )
  const pause = player.input(manual, 10.05)
  assert.ok(pause !== 'panic')
  assert.deepEqual(pause.change.release, [69 * 1024 + 81])
  assert.equal(player.tick(20), undefined)
  const chord = { ...manual, run: { id: 2, from: 28 } }
  const seek = player.input(chord, 25)
  assert.ok(seek !== 'panic')
  assert.deepEqual(
    seek.change.start.map((p) => p.key),
    [49, 52, 55, 58, 61, 64],
  )
  player.input({ ...chord, reg: presets[3] }, 25.2)
  player.tick(26)
  assert.equal(player.head?.seconds, 29)
  player.input({ ...manual, run: { id: 3, from: 0 } }, 27)
  assert.equal(player.head?.index, 0)
  assert.equal(player.input('panic', 28), 'panic')
  assert.equal(player.tick(29), undefined)
  assert.equal(player.head, undefined)
})

test('the quiet echo follows a seek and manual registration then overrides later cues', () => {
  const player = new Player(toccata)
  const message = { held: new Map<string, Key>(), reg: registration([69]), mix, run: { id: 1, from: 46.35 } }
  const echo = player.input({ ...message, automatic: true }, 0)
  assert.ok(echo !== 'panic')
  assert.ok(echo.control.shutters.Swell < 0.75)
  assert.ok(echo.change.start.some((p) => p.division === 'Swell'))
  const custom = player.input(message, 0.03)
  assert.ok(custom !== 'panic')
  assert.ok(custom.change.start.every((p) => p.number === 69))
  const newPhrase = player.tick(31.35)
  assert.ok(newPhrase && newPhrase !== 'panic')
  assert.ok(newPhrase.change.start.length > 0)
  assert.ok(newPhrase.change.start.every((p) => p.number === 69))
})

test('complete real-time score drives both wind chests and leaves no hanging pipes', () => {
  const player = new Player(toccata)
  const rate = 48000
  const engine = new Engine(rate, makeBank(rate))
  engine.listen({ x: 0, y: 1.56, z: 4.7, yaw: 0 })
  engine.send(
    player.input(
      { reg: toccata[0].reg, held: new Map(), mix: { ...mix, ...acoustics.cathedral }, run, automatic: true },
      0,
    ),
  )
  const left = new Float32Array(128),
    right = new Float32Array(128)
  let peak = 0,
    pedal = false,
    great = false
  let statement = 0,
    echo = 0
  const tail = new Float64Array(9)
  for (let i = 0; i < (duration + 9) * rate; i += 128) {
    const step = player.tick(i / rate)
    if (step && step !== 'panic') {
      engine.send(step)
      for (const p of step.change.start) {
        pedal ||= p.division === 'Pedal'
        great ||= p.division === 'Great'
      }
    }
    engine.render(left, right)
    if (i >= duration * rate) for (const x of left) tail[Math.floor(i / rate) - duration] += x * x
    if (i >= rate * 39.72 && i < rate * 43.72) for (const x of left) statement += x * x
    if (i >= rate * 46.35 && i < rate * 50.35) for (const x of left) echo += x * x
    for (let j = 0; j < left.length; j++) peak = Math.max(peak, Math.abs(left[j]), Math.abs(right[j]))
  }
  assert.ok(peak > 0.05 && peak <= 0.981)
  assert.ok(pedal && great)
  assert.ok(echo > 0 && statement > echo * 2)
  const decay = (-60 * 4) / (10 * Math.log10(tail[5] / tail[1]))
  assert.ok(decay > 6.8 && decay < 8.2, String(decay))
  assert.ok(tail[8] < tail[0] * 0.000001)
  assert.equal(player.head?.index, toccata.length - 1)
  assert.equal(engine.voices.size, 0)
})

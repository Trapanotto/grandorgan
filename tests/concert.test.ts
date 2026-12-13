import test from 'node:test'
import assert from 'node:assert/strict'
import { works, chapterAt } from '../src/instrument/concert.ts'
import { resolve, type Key } from '../src/instrument/action.ts'
import { Player } from '../src/sound/player.ts'
import { Engine } from '../src/sound/engine.ts'
import { makeBank } from '../src/sound/voicing.ts'
import { existsSync } from 'node:fs'

const library = works.map((w) => w.score)
const mix = { volume: 0.72, room: 0.42, decay: 3.7, concert: 440 }
test('concert scores include all three parts, every page and silent releases', () => {
  for (const [i, w] of works.entries()) {
    let last: Key[] = [],
      count = 0
    const sheets = new Set<number | string>(),
      voices = new Set<string>()
    let t = -1
    for (const f of w.score) {
      assert.ok(f.at > t)
      t = f.at
      for (const key of f.keys)
        if (!last.includes(key)) {
          count++
          assert.ok(resolve(f.reg, [key]).size)
          voices.add(key.manual)
        }
      sheets.add(w.page(f.at))
      last = f.keys
    }
    assert.equal(w.score[0].at, 0)
    assert.equal(count, [3774, 846, 350][i])
    assert.equal(t, [555, 244.8, 100.25][i])
    assert.deepEqual(last, [])
    assert.ok(voices.has('Pedal') && voices.has(w.manual))
    assert.equal(sheets.size, [6, 3, 2][i])
    for (const page of sheets) assert.ok(existsSync('public/score/' + page + '.png'))
    for (const [chapter, time] of Object.entries(w.chapters)) assert.equal(chapterAt(w, time), chapter)
  }
})
test('one audio player can change work and navigate every chapter', () => {
  const p = new Player(library[0], library)
  let id = 0
  for (const piece of [1, 2, 0]) {
    const w = works[piece]
    for (const from of Object.values(w.chapters)) {
      const input = { reg: w.score[0].reg, held: new Map(), mix, automatic: true }
      const command = p.input({ ...input, run: { piece, id: ++id, from } }, 240)
      assert.ok(command !== 'panic')
      assert.equal(p.head?.seconds, from)
      assert.equal(command.control, w.score.findLast((f) => f.at <= from)!.reg)
      p.input(input, 0.05)
      assert.equal(p.head, undefined)
    }
  }
})
test('full Franck and Buxtehude renders play all voices and release their wind', () => {
  const rate = 44100,
    bank = makeBank(rate)
  for (const piece of [1, 2]) {
    const player = new Player(library[0], library),
      w = works[piece]
    const engine = new Engine(rate, bank)
    engine.listen({ x: 0, y: 1.56, z: 4.7, yaw: 0 })
    engine.send(
      player.input(
        { reg: w.score[0].reg, held: new Map(), mix, automatic: true, run: { id: 1, piece, from: 0 } },
        0,
      ),
    )
    const l = new Float32Array(128),
      r = new Float32Array(128)
    let peak = 0
    const divisions = new Set<string>()
    for (let n = 0; n < (w.score.at(-1)!.at + 2) * rate; n += 128) {
      const c = player.tick(n / rate)
      if (c && c !== 'panic') {
        for (const v of c.change.start) divisions.add(v.division)
        engine.send(c)
      }
      engine.render(l, r)
      for (let j = 0; j < 128; j++) peak = Math.max(peak, Math.abs(l[j]), Math.abs(r[j]))
    }
    assert.deepEqual(
      divisions,
      new Set(piece === 1 ? ['Swell', 'Choir', 'Pedal', 'Orchestral'] : ['Solo', 'Great', 'Pedal']),
    )
    assert.ok(peak > 0.03 && peak <= 0.981)
    assert.equal(engine.voices.size, 0)
  }
})
test('expression swells within each Franck phrase and Buxtehude plays written ornaments', () => {
  const sw = (t: number) => works[1].score.findLast((f) => f.at <= t)!.reg.shutters.Swell
  assert.ok(sw(59) > sw(56) && sw(59) > sw(62))
  assert.ok(sw(142) > sw(130) && sw(142) > sw(149))
  let last: Key[] = []
  const melody: number[] = []
  for (const f of works[2].score) {
    if (f.at >= 7.5 && f.at < 11.6)
      for (const k of f.keys) if (k.manual === 'Solo' && !last.includes(k)) melody.push(k.midi)
    last = f.keys
  }
  assert.deepEqual(melody, [66, 67, 69, 67, 69, 67, 66, 67, 69, 70, 69, 67, 69])
})

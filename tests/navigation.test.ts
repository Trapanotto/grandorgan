import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { Action, registration, pipeAt } from '../src/instrument/action.ts'
import { stops, stop, manuals } from '../src/instrument/spec.ts'
import { RegistrationHistory } from '../src/ui/history.ts'
import { Player } from '../src/sound/player.ts'
import { mapping } from '../src/ui/keyboard.ts'
import { commandFor, allViews, adjacent, matchesStop } from '../src/ui/navigation.ts'
import { hallViews, consoleViews, initialView } from '../src/view/positions.ts'
import { caseScale, stageLevel, consoleCentre } from '../src/view/scale.ts'
import { fitField, referenceFrame, panorama } from '../src/view/survey.ts'
import { aisle, stallsLevel } from '../src/view/walk.ts'

test('every destination appears once and view shortcuts leave all playable keys free', () => {
  assert.equal(initialView, 'player')
  const expected = [...consoleViews, ...hallViews, 'bench', 'walk', 'passage', 'inside'].sort()
  assert.deepEqual([...allViews].sort(), expected)
  assert.equal(adjacent('dome', 1), 'panorama')
  assert.equal(adjacent('panorama', -1), 'dome')
  assert.equal(adjacent('bench', -1), 'left')
  for (const m of manuals)
    for (const code of [...mapping(3, m).keys(), 'KeyZ']) assert.equal(commandFor(code), undefined)
  assert.equal(commandFor('Digit0'), 'console')
  assert.equal(commandFor('KeyM'), 'focus')
  assert.equal(commandFor('KeyP'), 'demo')
  assert.equal(commandFor('KeyV'), 'views')
  assert.equal(commandFor('KeyR'), 'stops')
})
test('the stop finder distinguishes stop numbers, foot lengths, accents, works and active transfers', () => {
  const reg = registration([69], ['Swell-Great'])
  const search = (q: string, filter = 'all') => stops.filter((s) => matchesStop(s, q, filter, 'Great', reg))
  assert.deepEqual(search('69'), [stop(69)])
  assert.deepEqual(search('8'), [stop(8)])
  assert.deepEqual(
    search("8'"),
    stops.filter((s) => s.pitch === '8′'),
  )
  assert.ok(search('8′ diapason great').includes(stop(69)))
  assert.equal(search('flute cheminee').length, 1)
  assert.deepEqual(search('', 'drawn'), [stop(69)])
  assert.ok(search('', 'manual').some((s) => s.division === 'Swell'))
  assert.ok(!search('', 'manual').some((s) => s.division === 'Choir'))
  assert.ok(matchesStop(stop(52), '', 'manual', 'Choir', reg))
  assert.ok(matchesStop(stop(147), '', 'manual', 'Solo', reg))
  assert.ok(!matchesStop(stop(97), '', 'manual', 'Great', registration()))
})
test('individual valves can sound with all stops off, and share pipe ownership with a manual', () => {
  const a = new Action()
  const p = pipeAt(stop(69), 60, 0)!
  a.auditions.set(1, p)
  assert.deepEqual(a.update().start, [p])
  a.auditions.set(2, p)
  assert.deepEqual(a.update().start, [])
  a.reg = registration([69])
  assert.deepEqual(a.play('a', { manual: 'Great', midi: 60 }).start, [])
  a.auditions.clear()
  assert.deepEqual(a.update().release, [])
  assert.deepEqual(a.play('a').release, [p.id])
  a.auditions.set(2, p)
  a.update()
  assert.deepEqual(a.reset().release, [p.id])
  assert.equal(a.auditions.size, 0)
})
test('auditioning a pipe alongside the score leaves the automatic registration and its voices intact', () => {
  const reg = registration([69])
  const player = new Player([
    { at: 0, reg, keys: [{ manual: 'Great', midi: 60 }] },
    { at: 1, reg, keys: [] },
  ])
  const pipe = pipeAt(stop(75), 61, 0)!
  const msg = {
    held: new Map(),
    reg: registration(),
    run: { id: 1, from: 0 },
    automatic: true,
    mix: { concert: 440, volume: 0.7, room: 0.5 },
  }
  const start = player.input({ ...msg, auditions: new Map([[1, pipe]]) }, 0)
  assert.ok(start !== 'panic')
  assert.equal(start.change.start.length, 2)
  assert.equal(start.control, reg)
  const end = player.input(msg, 0.5)
  assert.ok(end !== 'panic')
  assert.deepEqual(end.change.release, [pipe.id])
  const off = player.tick(1)
  assert.ok(off && off !== 'panic')
  assert.deepEqual(off.change.release, [pipeAt(stop(69), 60, 0)!.id])
})
test('panorama projection stays aligned with the eight reference landmarks', () => {
  const { width, height } = referenceFrame
  const [eye, target, field] = panorama
  const camera = new PerspectiveCamera(field, width / height, 0.035, 130)
  camera.position.set(...eye)
  camera.lookAt(...target)
  camera.updateMatrixWorld()
  assert.ok(camera.position.distanceTo(new Vector3(...target)) < 50)
  // x is measured from the centreline, y from the top of the published photo.
  const { x, y } = caseScale
  const anchors = [
    [5.75 * x, (6.56 + 3.35 / 2) * y, 1.57, 49, 191],
    [5.75 * x, 4.28 * y, 2.1, 49, 225],
    [0, 11.67 * y, 1.55, 0, 166],
    [9.5 * x, 15.63 * y, 2.5, 81, 132],
    [0, 16.85 * y, 2.8, 0, 120],
    [0, stageLevel, consoleCentre, 0, 266],
    [aisle - 0.898, stallsLevel + 0.861, 22.851, 53, 331],
    [0, stallsLevel + 0.861, 22.851 + 23 * 0.846, 0, 480],
  ]
  const errors = anchors.map(([x, y, z, u, v]) => {
    const p = new Vector3(x, y, z).project(camera)
    return Math.hypot((p.x * width) / 2 - u, ((1 - p.y) * height) / 2 - v)
  })
  assert.ok(Math.max(...errors) < 9)
  assert.ok(Math.sqrt(errors.reduce((s, e) => s + e * e, 0) / errors.length) < 6)
  assert.ok(fitField(field, 0.8, width / height) > field)
  assert.ok(Math.abs(fitField(field, 2, width / height) - field) < 0.00001)
})

test('shutter undo follows gesture boundaries, decouples manual snapshots and stays bounded', () => {
  const h = new RegistrationHistory()
  const reg = registration([69])
  const edit = { reg, preset: 2, automatic: false }
  const pedal = {},
    slider = {}
  h.remember(edit, pedal)
  reg.shutters.Swell = 0.47
  h.remember(edit, pedal)
  reg.shutters.Swell = 0.4
  h.remember(edit, slider)
  reg.shutters.Solo = 0.56
  h.finish()
  h.remember(edit, slider)
  assert.equal(h.length, 3)
  assert.equal(h.pop()?.reg.shutters.Solo, 0.56)
  assert.deepEqual(h.pop()?.reg.shutters, { Orchestral: 0.88, Swell: 0.4, Solo: 1 })
  assert.equal(h.pop()?.reg.shutters.Swell, 0.91)
  for (let i = 0; i < 40; i++) h.remember({ ...edit, preset: i })
  assert.equal(h.length, 32)
  assert.equal(h.pop()?.preset, 39)
})

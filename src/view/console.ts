import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { Builder, ebony, gold, pale, label } from './builder.ts'
import { manuals, black, type Manual } from '../instrument/spec.ts'
import type { Key, Registration } from '../instrument/action.ts'
import { drawknobs } from './drawknobs.ts'
import { pistonRow } from '../instrument/pistons.ts'
import { pistonBuilder } from './pistons.ts'
import { musicBook } from './music.ts'
import { cabinet, mirror, keyTop, pistonRail } from './cabinet.ts'
import { expressionMeters, hinge, scoreClips } from './deskHardware.ts'
import { consoleCentre, deskOrigin as at, deskRise, deskScale, jambOffset, stageLevel } from './scale.ts'

export function consoleModel(redraw: () => void) {
  const b = new Builder()
  const pistons = pistonBuilder(b)
  const display = label('001', 0.072, 0.038, '#ff4a35', 'monospace')
  let lastSlot = 0
  function showSlot(slot: number) {
    if (slot === lastSlot) return
    const map = display.material.map!
    const canvas = map.image as HTMLCanvasElement
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.fillText(String(slot).padStart(3, '0'), 512, canvas.height * 0.54, 1000)
    map.needsUpdate = true
    lastSlot = slot
  }
  const glass = mirror(b, at)
  const oak = '#985d34',
    light = '#b47a44',
    blackwood = '#130e0c'
  const rail = deskRise + 1.035
  // The polished bench sits just behind the radiating pedalboard.
  const seat = at + 2.96
  b.bar('#8f5229', 0, 1.475, seat, 3.05, 0.114, 0.69, 1)
  b.bar('#6c331a', 0, 1.29, seat, 2.82, 0.259, 0.49, 1)
  for (const side of [-1, 1]) {
    b.bar('#784324', 1.28 * side, 0.66, seat, 0.17, 1.25, 0.527, 1)
    b.bar('#61341d', 1.28 * side, 0.09, seat, 0.32, 0.15, 0.825, 1)
    b.add('round', gold, [side * 1.421, 1.27, seat], [0.132, 0.126, 0.132], 3, [0, 0, Math.PI / 2])
  }
  b.bar('#6c331a', 0, 0.56, seat, 2.5, 0.13, 0.124, 1)
  b.bar(oak, 0, rail / 2, at - 0.295, 3.93, rail, 1.33, 1)
  b.bar(ebony, 0, 0.88, at + 0.38, 2.61, 1.56, 0.037)
  for (const x of [-1.48, 1.48]) {
    b.bar(oak, x, 0.185, at + 0.485, 0.69, 0.305, 0.63, 1)
    b.bar(oak, x, 0.89, at + 0.5, 0.42, 1.58, 0.26, 1)
    b.bar(gold, x, 0.84, at + 0.64, 0.013, 1.32, 0.026, 3)
    for (let j = 0; j < 5; j++) {
      const y = 0.56 + 0.19 * j
      const i = x < 0 ? j : j + 5
      b.add('round', gold, [x, y, at + 0.71], [0.084, 0.18, 0.084], 3, [Math.PI / 2, 0, 0])
      pistons.add('divisional:Pedal:' + i, String(i + 1), [x, y, at + 0.8], 1.95)
    }
  }
  b.bar(oak, 0, rail, at, 4.12, 0.091, 1.73, 1)
  b.bar(light, 0, rail - 0.04, at + 0.838, 4.12, 0.077, 0.047, 1)
  b.bar(oak, 0, deskRise + 1.8, at - 0.7, 4.14, 1.72, 0.23, 1)
  b.bar(light, 0, deskRise + 2.62, at - 0.62, 4.2, 0.073, 0.27, 1)
  // Inclined oak music rack, book ledge and brass lip.
  // Set the rail behind the playing surface, flush with the Solo felt.
  // The dials must not cover the upper manual's sharps when seen from above.
  const rackZ = at - 0.478
  const openScore = musicBook(b, rackZ, redraw)
  const setExpressions = expressionMeters(b, rackZ)
  scoreClips(b, rackZ)
  b.add('box', '#b6844d', [0, deskRise + 2.26, rackZ], [1.99, 0.81, 0.038], 1, [-0.21, 0, 0])
  b.bar(light, 0, deskRise + 1.877, rackZ + 0.131, 2.2, 0.028, 0.13, 1)
  b.bar(light, 0, deskRise + 1.881, rackZ + 0.195, 2.18, 0.024, 0.026, 1)
  b.bar(oak, 0, deskRise + 1.8, rackZ + 0.096, 2.26, 0.121, 0.119, 1)
  for (let j = 0; j < 12; j++)
    pistons.add(
      'piston:' + (j + 1),
      String(j + 1),
      [(j - 5.5) * 0.087, deskRise + 1.817, rackZ + 0.162],
      1.12,
    )
  for (const s of [-1, 1]) {
    b.frame([jambOffset * s, deskRise + 1.68, at + 0.04], -0.68 * s, () => {
      b.bar(oak, 0, 0.157, -0.31, 1.05, 1.82, 0.569, 1)
      for (let j = -2; j <= 2; j++) b.bar(oak, j * 0.234, 0.18, 0.025, 0.042, 1.744, 0.134, 1)
      b.bar(oak, 0, 1.094, 0, 1.12, 0.087, 0.53, 1)
      b.bar(light, 0, 1.046, 0.118, 1.05, 0.034, 0.089, 1)
      if (s < 0) {
        b.add('round', '#c0bbb5', [-0.117, -0.42, 0.098], [0.065, 0.036, 0.065], 3, [Math.PI / 2, 0, 0])
        b.add('round', '#706c65', [-0.117, -0.42, 0.125], [0.045, 0.027, 0.045], 3, [Math.PI / 2, 0, 0])
        b.add('ring', '#d9d6cf', [-0.117, -0.459, 0.142], [0.031, 0.04, 0.031], 3)
        for (const i of [-1, 1]) {
          const colour = i < 0 ? '#c5c5c1' : '#dbad61'
          const x = -0.117 + i * 0.014
          b.add('ring', colour, [x, -0.506, 0.145], [0.016, 0.019, 0.048], 3)
          b.beam(colour, [x, -0.526, 0.145], [x + i * 0.016, -0.58 + i * 0.014, 0.145], 0.009)
          b.bar(colour, x + i * 0.022, -0.58 + i * 0.014, 0.145, 0.021, 0.017, 0.008, 3)
          b.add('round', '#b2b1af', [0.117 + i * 0.043, -0.522, 0.1], [0.049, 0.04, 0.049], 3, [
            Math.PI / 2,
            0,
            0,
          ])
          b.add('ring', '#f1eae1', [0.117 + i * 0.043, -0.522, 0.12], [0.022, 0.022, 0.023], 3)
        }
      }
    })
    b.bar(oak, s * (jambOffset + 0.412), (deskRise + 2.82) / 2, at - 0.1, 0.17, deskRise + 2.82, 1.54, 1)
    b.bar(light, s * (jambOffset + 0.406), deskRise + 2.82, at - 0.11, 0.206, 0.043, 1.581, 1)
    const panelX = s > 0 ? 0.78 : -0.607
    const width = s > 0 ? 0.235 : 0.153
    b.bar(blackwood, panelX, deskRise + 1.809, rackZ + 0.163, width, 0.088, 0.018)
    for (const dx of [-width / 2 + 0.012, width / 2 - 0.012])
      for (const dy of [-0.032, 0.032])
        b.add('bead', pale, [panelX + dx, deskRise + 1.809 + dy, rackZ + 0.173], [0.009, 0.009, 0.006], 3)
    for (let i = 0; i < 2; i++) {
      const x = panelX + (i - 0.5) * (s > 0 ? 0.086 : 0.065)
      if (s === 1) {
        const lcd = i ? label('12', 0.072, 0.038, '#86ef7a', 'monospace') : display
        lcd.position.set(x, deskRise + 1.81, rackZ + 0.175)
        b.group.add(lcd)
      } else {
        b.add('round', gold, [x, deskRise + 1.81, rackZ + 0.177], [0.049, 0.013, 0.049], 3, [
          Math.PI / 2,
          0,
          0,
        ])
        b.add('round', '#241b16', [x, deskRise + 1.81, rackZ + 0.189], [0.042, 0.013, 0.042], 0, [
          Math.PI / 2,
          0,
          0,
        ])
        b.add('bead', i ? '#829533' : '#ec3524', [x, deskRise + 1.81, rackZ + 0.2], [0.016, 0.016, 0.016], 4)
      }
    }
    for (const height of [1.56, 2.55]) hinge(b, s, at, deskRise + height)
  }
  const keys: T.Mesh[] = []
  const knobs = drawknobs(b, at)
  const markers: T.Mesh[] = []
  const white = keyTop(false)
  const dark = keyTop(true)
  const pressedNatural = keyTop(false, true)
  const pressedSharp = keyTop(true, true)
  const pedalEbony = new T.MeshStandardMaterial({ color: 0x171416, roughness: 0.22 })
  const porcelain = new T.MeshStandardMaterial({ color: 0xeee6d7, roughness: 0.235 })
  const pedalWood = new T.MeshStandardMaterial({ color: 0xb0773e })
  const lit = new T.MeshStandardMaterial({ color: 0xffcd72, emissive: 0x612700 })
  const cube = new T.BoxGeometry()
  const natural = new RoundedBoxGeometry(0.055, 0.045, 0.355, 2, 0.004)
  const accidental = new RoundedBoxGeometry(0.032, 0.061, 0.205, 2, 0.004)
  // Slightly narrower crowns and a sloping nose above the natural key tops.
  const vertices = accidental.attributes.position
  for (let i = 0; i < vertices.count; i++) {
    const crown = Math.max(vertices.getY(i), 0) / 0.0305
    const z = vertices.getZ(i)
    vertices.setX(i, vertices.getX(i) * (1 - 0.085 * crown))
    if (z > 0) vertices.setZ(i, z - 0.009 * crown)
  }
  const foot = new RoundedBoxGeometry(0.069, 0.064, 1.13, 2, 0.009)
  const raised = new RoundedBoxGeometry(0.055, 0.132, 0.41, 2, 0.009)
  manuals.forEach((manual, m) => {
    const pedal = m === 4
    const y = pedal ? 0.22 : deskRise + 1.25 + (0.0635 * m) / deskScale,
      z = pedal ? at + 1.17 : at + 0.56 - 0.249 * m
    const w = pedal ? 0.134 : 0.057
    b.bar(ebony, 0, y - 0.086, z - 0.165, pedal ? 2.69 : 2.19, 0.099, pedal ? 1.19 : 0.64)
    if (!pedal) {
      b.bar(m ? '#794921' : '#462314', 0, y - 0.079, z + 0.165, 2.24, 0.104, 0.047, pistonRail)
      b.bar('#610914', 0, y + 0.027, z - 0.129, 2.04, 0.016, 0.018)
      b.bar('#432a12', 0, y - 0.031, z + 0.19, 2.067, 0.012, 0.006, 1)
      for (const side of [-1, 1]) {
        const cheek = new T.Shape()
        cheek.moveTo(-0.196, -0.121)
        cheek.lineTo(0.178, -0.121)
        cheek.bezierCurveTo(0.13, -0.048, 0.234, -0.053, 0.234, 0.003)
        cheek.quadraticCurveTo(0.234, 0.052, 0.181, 0.052)
        cheek.lineTo(-0.196, 0.052)
        cheek.closePath()
        const geo = new T.ExtrudeGeometry(cheek, {
          depth: 0.082,
          bevelSegments: 3,
          bevelThickness: 0.004,
          bevelSize: 0.003,
          curveSegments: 10,
        })
        geo.translate(0, 0, -0.041).rotateY(-Math.PI / 2)
        const end = new T.Mesh(geo, porcelain)
        end.userData.keyCheek = true
        end.position.set(side * 1.073, y, z)
        b.group.add(end)
        if (side === 1 && (m === 1 || m === 2)) {
          const tab = new T.Group()
          tab.userData.action = m === 1 ? 'advance' : 'back'
          const key = new T.Mesh(new RoundedBoxGeometry(0.064, 0.015, 0.119, 2, 0.004), porcelain)
          const legend = label(m === 1 ? 'ADV' : 'BACK', 0.059, 0.022, '#271708', 'Arial')
          legend.rotation.x = -Math.PI / 2
          legend.position.y = 0.008
          tab.add(key, legend)
          tab.position.set(1.073, y + 0.067, z + 0.123)
          tab.rotation.x = -0.079
          b.group.add(tab)
        }
      }
      const text = label(['I', 'II', 'III', 'IV'][m], 0.058, 0.056)
      text.position.set(-1.005, y - 0.078, z + 0.195)
      b.group.add(text)
      const marker = new T.Mesh(cube, lit)
      marker.scale.set(0.058, 0.022, 0.012)
      marker.position.set(1.002, y - 0.074, z + 0.195)
      b.group.add(marker)
      markers.push(marker)
      const row = pistonRow(manual)
      row.forEach((p, i) => {
        const gap = i >= 5 && row.length > 11 ? 0.055 : 0
        const x = (i - (row.length - 1) / 2) * 0.102 + gap + (i === row.length - 1 ? 0.116 : 0)
        pistons.add('divisional:' + manual + ':' + i, p.caption, [x, y - 0.059, z + 0.192])
      })
    }
    let j = 0
    for (let midi = 36; midi <= (pedal ? 67 : 96); midi++) {
      const sharp = black(midi)
      const k = new T.Mesh(
        pedal ? (sharp ? raised : foot) : sharp ? accidental : natural,
        pedal ? (sharp ? pedalEbony : pedalWood) : sharp ? dark : white,
      )
      const x = (j - (pedal ? 9 : 17.5) - (sharp ? 0.5 : 0)) * w
      k.position.set(
        x,
        y + (sharp ? (pedal ? 0.06 : 0.031) : 0) + (pedal ? 0.081 * x * x : 0),
        z - (sharp ? (pedal ? 0.32 : 0.073) : 0),
      )
      if (pedal) k.rotation.y = 0.092 * x
      k.userData = {
        manual,
        midi,
        y: k.position.y,
        material: k.material,
        pressed: pedal ? lit : sharp ? pressedSharp : pressedNatural,
        pedal,
        active: false,
        travel: 0,
      }
      if (!sharp) j++
      keys.push(k)
      b.group.add(k)
    }
  })
  for (const x of [-1.356, 1.356]) b.bar(oak, x, 0.226, at + 1.19, 0.092, 0.224, 1.31, 1)
  b.bar(oak, 0, 0.129, at + 1.805, 2.791, 0.206, 0.117, 1)
  const shoes = [-1, 0, 1].map((i) => {
    const pedal = new Builder()
    pedal.bar('#2d2724', 0, 0, 0, 0.259, 0.453, 0.067)
    for (let j = -5; j <= 5; j++) pedal.bar('#534e44', 0, j * 0.037, 0.041, 0.235, 0.015, 0.022)
    const g = pedal.finish()
    g.userData.action = 'shoe:' + ['Orchestral', 'Swell', 'Solo'][i + 1]
    g.position.set(i * 0.323, 0.932, at + 0.725)
    b.group.add(g)
    return g
  })
  const plate = label('HARRISON   &   HARRISON', 0.388, 0.038, '#342216')
  plate.position.set(0.754, deskRise + 2.34, rackZ + 0.012)
  plate.rotation.x = -0.21
  b.group.add(plate)
  b.group.scale.setScalar(deskScale)
  b.group.position.set(0, stageLevel, consoleCentre - at * deskScale)
  let keysMoving = false
  return {
    group: cabinet(b, redraw),
    glass,
    openScore,
    showSlot,
    keys,
    push: pistons.push,
    update(held: Iterable<Key>, reg: Registration, manual: Manual) {
      knobs.update(reg)
      setExpressions(reg)
      Object.values(reg.shutters).forEach((value, i) => (shoes[i].rotation.x = -0.98 + value * 0.69))
      markers.forEach((m, i) => (m.visible = manuals[i] === manual))
      const notes = new Set(Array.from(held, (k) => k.manual + k.midi))
      for (const key of keys) {
        const d = key.userData
        const on = notes.has(d.manual + d.midi)
        if (d.active !== on) keysMoving = true
        d.active = on
        key.material = on ? d.pressed : d.material
      }
    },
    advance(dt: number) {
      const changed = knobs.advance(dt)
      if (!keysMoving) return changed
      keysMoving = false
      for (const key of keys) {
        const d = key.userData
        const delta = Number(d.active) - d.travel
        if (!delta) continue
        const step = dt / (d.active ? 0.032 : 0.054)
        d.travel += Math.sign(delta) * Math.min(Math.abs(delta), step)
        keysMoving ||= d.travel !== Number(d.active)
        const ease = d.travel * d.travel * (3 - 2 * d.travel)
        key.position.y = d.y - (d.pedal ? 0.032 : 0.018) * ease
        key.rotation.x = (d.pedal ? 0.047 : 0.041) * ease
      }
      return true
    },
  }
}

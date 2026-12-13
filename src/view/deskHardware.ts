import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Registration } from '../instrument/action.ts'
import { type Builder, gold, pale } from './builder.ts'
import { deskRise } from './scale.ts'

// The scales in the photographs cannot be read. Use their positions for
// three expression indicators linked to the same controls as the shoes.
export function expressionMeters(b: Builder, rackZ: number) {
  const shell = new RoundedBoxGeometry(0.124, 0.118, 0.018, 2, 0.005)
  const dial = new T.PlaneGeometry(0.115, 0.112)
  const needle = new T.BoxGeometry(0.003, 0.042, 0.002).translate(0, 0.02, 0)
  const spindle = new T.CylinderGeometry(0.009, 0.011, 0.01, 24).rotateX(Math.PI / 2)
  const bakelite = new T.MeshStandardMaterial({ color: 0x151316, roughness: 0.29 })
  const nickel = new T.MeshStandardMaterial({ color: 0xa39784, metalness: 0.72, roughness: 0.21 })
  const pointer = new T.MeshStandardMaterial({ color: 0xffedc4, emissive: 0x3b2f1c })
  const meters = (['Orchestral', 'Swell', 'Solo'] as const).map((box, i) => {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const g = c.getContext('2d')!
    g.fillStyle = '#0a0a0d'
    g.fillRect(0, 0, 256, 256)
    g.translate(128, 158)
    g.fillStyle = '#eee6ce'
    g.textAlign = 'center'
    for (let j = 0; j <= 20; j++) {
      const angle = (j / 20 - 0.5) * 2.34
      g.save()
      g.rotate(angle)
      g.fillRect(-1.5, -98, 3, j % 2 ? 9 : 17)
      g.restore()
      g.font = 'bold 20px Arial'
      if (!(j % 4)) g.fillText(String(j / 2), 113 * Math.sin(angle), 7 - 113 * Math.cos(angle))
    }
    g.font = 'bold 24px Arial'
    g.fillText(box.toUpperCase(), 0, 66, 192)
    const map = new T.CanvasTexture(c)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
    const group = new T.Group()
    group.name = 'expression-dial'
    group.position.set([-0.994, -0.775, 0.994][i], deskRise + 1.8, rackZ + 0.163)
    group.userData.action = 'shoe:' + box
    const face = new T.Mesh(dial, new T.MeshStandardMaterial({ map, roughness: 0.32 }))
    face.position.z = 0.0095
    const hand = new T.Mesh(needle, pointer)
    hand.position.set(0, -0.013, 0.011)
    const pin = new T.Mesh(spindle, nickel)
    pin.position.set(0, -0.013, 0.015)
    group.add(new T.Mesh(shell, bakelite), face, hand, pin)
    b.group.add(group)
    return { box, hand }
  })
  return (reg: Registration) => {
    for (const { box, hand } of meters) hand.rotation.z = (0.5 - reg.shutters[box]) * 2.34
  }
}

export function scoreClips(b: Builder, rackZ: number) {
  const y = deskRise + 1.895
  for (const side of [-1, 1]) {
    const x = 0.77 * side
    b.bar('#b58241', x, y - 0.004, rackZ + 0.154, 0.156, 0.004, 0.073, 3)
    for (const dx of [-0.056, 0.056]) {
      b.add('bead', pale, [x + dx, y - 0.002, rackZ + 0.143], [0.014, 0.004, 0.014], 3)
      b.add('box', '#312115', [x + dx, y, rackZ + 0.143], [0.01, 0.001, 0.002], 0, [0, dx * 19, 0])
    }
    for (let j = -2; j <= 2; j++)
      b.add('round', j % 2 ? gold : pale, [x + j * 0.03, y, rackZ + 0.185], [0.012, 0.029, 0.012], 3, [
        0,
        0,
        Math.PI / 2,
      ])
    const z = rackZ + 0.19
    b.add('bead', gold, [side * 0.465, y, z], [0.036, 0.02, 0.026], 3)
    b.beam(pale, [side * 0.465, y, z], [side * 0.432, y + 0.032, z], 0.008)
    b.beam(pale, [side * 0.432, y + 0.032, z], [side * 0.293, y + 0.039, z - 0.021], 0.008)
    b.add('bead', gold, [side * 0.293, y + 0.039, z - 0.021], [0.014, 0.012, 0.012], 3)
  }
}

export function hinge(b: Builder, side: number, at: number, y: number) {
  const x = side * 2.065
  const z = at + 0.673
  b.bar('#604127', x, y, z, 0.088, 0.172, 0.009)
  b.bar('#bf8c45', x, y, z + 0.006, 0.08, 0.164, 0.008, 3)
  for (const dy of [-0.06, 0.06]) {
    b.add('bead', pale, [x, y + dy, z + 0.011], [0.018, 0.018, 0.008], 3)
    b.add('box', '#362012', [x, y + dy, z + 0.015], [0.013, 0.003, 0.002], 0, [0, 0, dy * 12])
  }
  for (let j = -2; j <= 2; j++)
    b.add(
      'round',
      j % 2 ? gold : '#d9b976',
      [x - side * 0.042, y + j * 0.033, z + 0.013],
      [0.025, 0.032, 0.025],
      3,
    )
}

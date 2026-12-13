import * as T from 'three'
import { hall } from './scale.ts'
import { Builder, brass, gold, pale, ebony } from './builder.ts'

// The historical reconfiguration left 85 diffusers. The rings, diameters,
// inclinations and height offsets here are a photographic approximation.
export const arrays = [
  [3.6, 6],
  [7.75, 12],
  [12, 18],
  [16.45, 23],
  [21.2, 26],
] as const

export function canopy(b: Builder) {
  const sx = hall.width / 58,
    sz = hall.length / 58
  const obstacles: { x: number; z: number; r: number }[] = []
  const steel = '#302929',
    cord = '#201d1c'
  const pi = Math.PI
  b.add('round', '#2b1919', [0, 27.88, 25], [61, 0.4, 61])
  for (let j = 0; j < 6; j++) {
    const r = 1.51 + 0.6 * j
    b.add('ring', j % 2 ? brass : ebony, [0, 27.6, 25], [r, r, 0.9], j % 2 ? 3 : 0, [pi / 2, 0, 0])
  }
  for (let i = 0; i < 40; i++) {
    const a = (2 * pi * i) / 40
    b.frame([29 * Math.sin(a), 0, 25 - 29 * Math.cos(a)], -a, () => {
      for (let j = 0; j < 8; j++) {
        const y = (k: number) => 20.66 + 7.25 * Math.sin(k * 0.185)
        const u = j + 0.5,
          angle = -Math.atan2(y(j + 1) - y(j), 3.52)
        const w = (2 * Math.PI * (29 - j * 3.52)) / 40
        b.add(
          'box',
          j % 2 ? '#2e1a16' : '#291a15',
          [0, (y(j + 1) + y(j)) * 0.5 + 0.28, u * 3.52],
          [w * 1.06, 0.084, 3.65 / Math.cos(angle)],
          0,
          [angle, 0, 0],
        )
        if (j < 6) {
          b.bar('#a98355', 0, y(j) - 0.42, j * 3.52, w, 0.044, 0.06, 3)
          b.add('bead', brass, [0, y(j) - 0.61, j * 3.52], [0.265, 0.23, 0.24], 3)
        }
      }
    })
  }
  for (const [radius, n] of arrays) {
    for (let i = 0; i < n; i++) {
      const a = ((i + radius * 0.13) * 2 * pi) / n
      const y = 22.7 + 0.35 * Math.sin(3 * a) - 0.0027 * radius * radius
      const d = radius < 5 ? 3.05 : 3.34 + 0.29 * Math.sin(7 * a)
      const x = radius * Math.sin(a),
        z = 25 - radius * Math.cos(a)
      obstacles.push({ x: x * sx, z: z * sz, r: d / 2 + 0.107 })
      b.frame([x, y, z], 0, () => {
        b.basis.scale(new T.Vector3(1 / sx, 1, 1 / sz))
        b.basis.multiply(new T.Matrix4().makeRotationY(-a))
        b.add('reflector', i % 3 ? '#eee4ce' : '#f9e4c5', [0, 0, 0], [d, d * 0.208, d], 6, [
          0.05 + radius * 0.005,
          0,
          0,
        ])
        b.add('round', '#ab916b', [0, 0.24, 0], [0.55, 0.19, 0.55], 3)
        b.add('round', steel, [0, 0.365, 0], [0.26, 0.22, 0.26])
        for (const side of [-1, 1]) {
          b.beam(cord, [side * 0.15, 0.275, 0], [side * 0.45, 5, 0], 0.022, 0)
          b.beam(steel, [side * 0.8, 0.075, 0], [side * 0.12, 0.53, 0], 0.026, 0)
        }
      })
    }
  }
  // A bridged, suspended lighting truss and yoke-mounted spotlights.
  function bridge(z: number, y: number, n: number, pitch: number) {
    const w = n * pitch
    for (const side of [-1, 1])
      for (const h of [-1, 1])
        b.beam(
          steel,
          [-w / 2, y + h * 0.235, z + side * 0.29],
          [w / 2, y + h * 0.235, z + side * 0.29],
          0.082,
          0,
        )
    for (let j = 0; j <= n; j++) {
      const x = -w / 2 + j * pitch
      if (j % 4 === 0) {
        // Route vertical drops between the round shells, including on
        // the rotated side bridges. A short outrigger carries each offset.
        let anchor: T.Vector3 | undefined
        for (let i = 0; i <= 32 && !anchor; i++) {
          for (let j = -i; j <= i; j++) {
            const k = i - Math.abs(j)
            for (const dz of [k, -k]) {
              const local = new T.Vector3(x + 0.12 * j, y, z + 0.12 * dz)
              const p = local.clone().applyMatrix4(b.basis)
              if (obstacles.every((o) => Math.hypot(p.x * sx - o.x, p.z * sz - o.z) > o.r)) {
                anchor = local
                break
              }
            }
            if (anchor) break
          }
        }
        if (anchor) {
          const { x: ax, z: az } = anchor
          b.beam(steel, [x, y, z], [ax, y + 0.23, az], 0.099, 0)
          b.beam(cord, [ax, y + 0.23, az], [ax, 26, az], 0.049, 0)
          b.bar(steel, ax, y + 0.45, az, 0.16, 0.48, 0.21)
        }
        b.beam(steel, [x, y - 0.22, z - 0.29], [x, y + 0.22, z + 0.29], 0.051)
      }
      if (j === n) break
      for (const s of [-1, 1]) {
        for (const h of [-1, 1]) {
          const dx = x + ((h + 1) * pitch) / 4
          b.beam(
            steel,
            [dx, y + 0.23 * h, z + 0.29 * s],
            [dx + pitch / 2, y - 0.23 * h, z + 0.29 * s],
            0.043,
            0,
          )
        }
      }
      b.frame([x + pitch * 0.5, y - 0.35, z], x * 0.028, () => {
        b.bar(steel, 0, 0, 0, 0.54, 0.17, 0.42)
        for (const side of [-1, 1]) b.bar(steel, 0.225 * side, -0.21, 0, 0.06, 0.38, 0.12)
        b.add('round', '#1a1a1c', [0, -0.375, 0], [0.388, 0.465, 0.388], 0, [0.52, 0, 0])
        b.add('round', '#3d3a39', [0, -0.535, -0.094], [0.405, 0.099, 0.405], 0, [0.52, 0, 0])
        b.add(
          'round',
          j % 3 === 0 ? pale : '#91856c',
          [0, -0.585, -0.123],
          [0.294, 0.04, 0.294],
          j % 3 === 0 ? 4 : 3,
          [0.52, 0, 0],
        )
      })
    }
  }
  bridge(7.84, 19.7, 20, 1)
  bridge(15.64, 20.35, 16, 1.12)
  for (const side of [-1, 1]) {
    b.frame([13.25 * side, 0, 10.4], Math.PI / 2, () => {
      bridge(0, 19.36, 8, 0.8)
    })
  }
  for (let j = 0; j < 40; j++) {
    const a = (2 * pi * j) / 40
    b.frame([25.5 * Math.sin(a), 20.24, 25 - 25.5 * Math.cos(a)], -a, () => {
      b.add('round', gold, [0, -0.05, 0], [0.42, 0.29, 0.42], 3)
      b.add('bead', '#fff3cf', [0, -0.206, 0], [0.36, 0.17, 0.36], 4)
      b.bar(steel, 0, 0.28, 0, 0.061, 0.62, 0.061)
    })
  }
}

import * as T from 'three'
import { Builder, ebony, brass, gold, oak, label } from './builder.ts'
import { dimensions } from '../instrument/dimensions.ts'
import { stop } from '../instrument/spec.ts'
import { colours } from '../sound/voicing.ts'
import { rankPipes } from '../instrument/ranks.ts'
import { type Pipe } from '../instrument/action.ts'
import type { Telemetry } from '../sound/engine.ts'

export function cutaway() {
  const b = new Builder()
  const fan = new Builder(),
    reservoir = new Builder()
  const bronze = '#ba7536'
  // Blower, duct, sprung reservoir and common wind chest.
  b.add('round', ebony, [-5.3, 1.15, 0], [2.27, 1, 2.27], 0, [Math.PI / 2, 0, 0])
  b.add('ring', gold, [-5.3, 1.15, 0.58], [1.08, 1.08, 0.63], 3)
  b.add('ring', '#715639', [-5.3, 1.15, 0.59], [0.98, 0.98, 0.45], 3)
  for (let j = 0; j < 18; j++) {
    const a = (j * Math.PI) / 9
    b.add(
      'bead',
      '#fff0c1',
      [-5.3 + 1.079 * Math.cos(a), 1.15 + 1.079 * Math.sin(a), 0.654],
      [0.065, 0.065, 0.035],
      3,
    )
  }
  for (const side of [-1, 1]) {
    b.bar('#422313', -5.3 + side * 0.73, 0.22, 0, 0.19, 0.34, 0.81, 1)
    b.bar(brass, -5.3 + side * 0.73, 0.054, 0, 0.42, 0.064, 0.96, 3)
    b.add('round', brass, [side * 3.36, 1.03, 0], [0.79, 0.128, 0.79], 3, [0, 0, Math.PI / 2])
    b.add('round', gold, [side * 3.42, 1.03, 0], [0.801, 0.03, 0.801], 3, [0, 0, Math.PI / 2])
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3
      b.add(
        'round',
        '#513f2f',
        [side * 3.36, 1.03 + 0.348 * Math.cos(a), 0.348 * Math.sin(a)],
        [0.055, 0.232, 0.055],
        3,
        [0, 0, Math.PI / 2],
      )
    }
  }
  for (let i = 0; i < 9; i++) {
    const a = (i * 2 * Math.PI) / 9
    fan.add('box', bronze, [0.54 * Math.cos(a), 0.54 * Math.sin(a), 0], [0.88, 0.24, 0.11], 3, [
      0.25,
      0,
      a + 0.31,
    ])
  }
  fan.add('round', gold, [0, 0, 0.08], [0.48, 0.32, 0.48], 3, [Math.PI / 2, 0, 0])
  fan.group.position.set(-5.3, 1.15, 0.53)
  b.beam(bronze, [-4.52, 1.03, 0], [-2.71, 1.03, 0], 0.59)
  b.beam(bronze, [2.71, 1.03, 0], [5.33, 1.03, 0], 0.59)
  b.beam(bronze, [5.32, 1.03, 0], [5.32, 2.82, 0], 0.59)
  for (let i = 0; i < 9; i++) {
    b.add('ring', gold, [5.33, 1.14 + 0.19 * i, 0], [0.33, 0.33, 0.33], 3, [Math.PI / 2, 0, 0])
    reservoir.bar(
      i % 2 ? '#8e3724' : '#451818',
      0,
      0.31 + 0.132 * i,
      0,
      i % 2 ? 5.72 : 5.52,
      0.149,
      i % 2 ? 1.82 : 1.67,
      1,
    )
  }
  reservoir.bar(oak, 0, 1.57, 0, 6, 0.2, 2, 1)
  reservoir.bar(gold, 0, 1.68, 0, 5.94, 0.07, 2, 3)
  b.bar(oak, 0, 0.18, 0, 6, 0.21, 2, 1)
  for (let i = -2; i <= 2; i++) {
    b.beam(ebony, [i * 1.16, 0.11, 1], [i * 1.16, 1.68, 1], 0.053)
    for (const y of [0.18, 1.58]) reservoir.bar(brass, i * 1.16, y, 1.02, 0.19, 0.178, 0.05, 3)
    for (const z of [-0.66, 0.66]) {
      reservoir.bar('#493627', i * 1.16, 1.754, z, 0.85, 0.09, 0.39, 1)
      for (const side of [-1, 1]) b.beam(brass, [i * 1.16, 1.85, z], [i * 1.16 + side * 0.32, 2.21, z], 0.038)
    }
  }
  b.bar(oak, 0, 2.73, 0, 14, 0.86, 1.63, 1)
  for (const y of [2.24, 3.17]) b.bar(gold, 0, y, 0, 14.18, 0.104, 1.75, 3)
  b.bar(ebony, 0, 2.68, 0.841, 13.76, 0.47, 0.037)
  for (let i = -21; i <= 21; i++)
    for (const y of [2.36, 3.011]) b.add('bead', brass, [i * 0.32, y, 0.829], [0.051, 0.052, 0.043], 3)
  const group = new T.Group()
  const equipment = b.finish()
  equipment.add(fan.finish(), reservoir.finish())
  group.add(equipment)
  let rack = new T.Group(),
    lamps: T.Mesh[] = []
  let pipes: Pipe[] = []
  const cube = new T.BoxGeometry()
  const proxy = new T.InstancedMesh(cube, new T.MeshBasicMaterial(), 68)
  proxy.visible = false
  group.add(proxy)
  const glass = new T.MeshBasicMaterial({ color: 0xffc35b })
  const dark = new T.MeshBasicMaterial({ color: 0x553424 })
  let current = -1
  function select(number: number, rank: number, metric: boolean) {
    const code = (number * 10 + rank) * (metric ? -1 : 1)
    if (current === code) return
    current = code
    group.remove(rack)
    for (const m of rack.children) {
      if (m instanceof T.InstancedMesh) {
        m.dispose()
        m.material.dispose()
      } else if (m instanceof T.Mesh && m.geometry !== cube) {
        m.geometry.dispose()
        m.material.map?.dispose()
        m.material.dispose()
      }
    }
    const s = stop(number)
    pipes = rankPipes(number, rank)
    const first = pipes[0].key,
      last = pipes.at(-1)!.key
    const w = 13.55 / pipes.length
    const r = new Builder()
    proxy.count = pipes.length
    const total = pipes.reduce((sum, p) => sum + dimensions(p).diameter + 0.031, 0)
    const unit = metric ? 0.42 : 1
    const span = metric ? total / unit : 13.55
    const highest = Math.max(...pipes.map((p) => dimensions(p).length))
    const fit = metric ? Math.min(14 / (span + 2), 9.72 / (highest / unit + 4.6)) : 1
    group.scale.setScalar(fit)
    group.position.y = metric ? 4.96 - (fit * (highest / unit + 4.12)) / 2 : 0
    equipment.scale.x = span / 13.55
    let edge = -span / 2
    if (metric) {
      const x = -span / 2 - 0.53
      r.bar('#e0c689', x, 4.05 + highest / unit / 2, 0, 0.021, highest / unit, 0.021, 4)
      const step = highest > 4 ? 1 : highest > 1 ? 0.5 : 0.1
      for (let i = 0; i * step <= highest; i++) {
        const y = 4.05 + (i * step) / unit
        r.bar('#e0c689', x, y, 0, 0.17, 0.016, 0.021, 4)
        const tag = label(Number((step * i).toFixed(1)) + ' m', 0.61, 0.22)
        tag.position.set(x - 0.47, y, 0)
        r.group.add(tag)
      }
    }
    lamps = []
    for (const pipe of pipes) {
      const { key } = pipe
      const { length, diameter, capped } = dimensions(pipe)
      const spacing = metric ? (diameter + 0.031) / unit : w
      const x = edge + spacing / 2
      edge += spacing
      const reed = !!colours[s.tone].resonance
      const h = metric ? length / unit : 0.32 + 1.55 * Math.log1p(length * 3)
      const d = metric ? diameter / unit : w * (0.92 - (0.36 * (key - first)) / (last - first))
      const colour = s.tone === 'wood' ? '#a76837' : '#d5cdba'
      proxy.setMatrixAt(
        key - first,
        new T.Matrix4().makeScale(spacing, h + 0.83, d).setPosition(x, 3.64 + h / 2, 0),
      )
      r.add('taper', brass, [x, 3.64, 0], [d, 0.82, d], 3)
      r.add(
        s.tone === 'wood' ? 'box' : reed ? 'taper' : 'round',
        colour,
        [x, 4.05 + h / 2, 0],
        [d, h, d],
        s.tone === 'wood' ? 1 : 2,
      )
      if (capped) {
        r.add('round', oak, [x, 4.1 + h, 0], [d * 1.08, 0.09, d * 1.08], 1)
        r.add('round', brass, [x, 4.2 + h, 0], [d * 0.31, 0.19, d * 0.31], 3)
      }
      if (reed) r.add('round', gold, [x, 4.17, 0], [d * 0.72, 0.41, d * 0.72], 3)
      const lip = Math.min(0.115, d * 0.32)
      if (!reed) {
        r.bar(ebony, x, 4.05 + lip * 0.71, d * 0.496, d * 0.72, lip, 0.014)
        r.bar(brass, x, 4.05, d * 0.51, d * 0.75, 0.3 * lip, 0.019, 3)
        for (const side of [-1, 1])
          r.beam(
            colour,
            [x + side * d * 0.36, 4.05 + lip, d * 0.46],
            [x, 4.05 + 2 * lip, d * 0.48],
            d * 0.04,
            2,
          )
      }
      if (!capped) r.add('round', '#161313', [x, 4.052 + h, 0], [d * 0.922, 0.008, d * 0.922])
      r.add('round', brass, [x, 3.26, 0], [d * 0.41, 0.057, d * 0.41], 3)
      r.add('round', gold, [x, 4.02 + h, 0], [d * 1.08, 0.036, d * 1.08], 3)
      r.bar('#b47537', x, 2.945, 0.89, spacing * 0.095, 0.29, 0.046, 3)
      r.add('bead', gold, [x, 3.049, 0.899], [spacing * 0.31, 0.069, 0.065], 3)
      const valve = new T.Mesh(cube, dark)
      valve.position.set(x, 2.69, 0.91)
      valve.scale.set(spacing * 0.66, 0.31, 0.1)
      const glow = new T.Mesh(cube, glass)
      glow.scale.set(d * 0.56, h + 0.72, 0.02)
      glow.position.set(x, 3.68 + h / 2, d * 0.58)
      glow.visible = false
      valve.userData = { pipe, glow, h }
      lamps.push(valve)
      r.group.add(valve, glow)
    }
    rack = r.finish()
    group.add(rack)
    proxy.computeBoundingSphere()
  }
  const motes = Array.from({ length: 21 }, () => {
    const m = new T.Mesh(cube, glass)
    m.scale.set(0.094, 0.074, 0.064)
    equipment.add(m)
    return m
  })
  let last = 0,
    travel = 0
  return {
    group,
    select,
    inspect(ray: T.Raycaster) {
      const hit = ray.intersectObject(proxy, false)[0]
      return hit && hit.instanceId !== undefined ? pipes[hit.instanceId] : undefined
    },
    animate(time: number, stats: Telemetry | undefined) {
      const dt = Math.min(0.08, time - last)
      last = time
      const load = stats?.load.reduce((a, v) => a + v, 0) ?? 0
      fan.group.rotation.z -= dt * (1.1 + Math.min(6, load * 0.33))
      travel += dt * (2 + Math.min(10, load * 0.54))
      reservoir.group.scale.y = 1 - Math.min(0.43, (1 - (stats?.trunk ?? 1)) * 5)
      for (const v of lamps) {
        const speech = stats?.speech[v.userData.pipe.id]
        const on = speech?.open
        v.material = on ? glass : dark
        const glow = v.userData.glow
        glow.visible = !!speech && speech.level > 0.003
        glow.scale.y = (v.userData.h + 0.72) * Math.min(1, speech?.level ?? 0)
        glow.position.y = 3.32 + glow.scale.y * 0.5
        v.position.y = on ? 2.62 : 2.69
      }
      for (let i = 0; i < motes.length; i++) {
        const u = (travel + i * 0.642) % 13
        motes[i].visible = load > 0.004
        motes[i].position.set(
          Math.min(5.32, u - 4.4),
          1.02 + Math.min(1.32, Math.max(0, u - 9.72)),
          Math.abs(u - 4.4) < 3 ? 1.08 : 0.31,
        )
      }
    },
  }
}

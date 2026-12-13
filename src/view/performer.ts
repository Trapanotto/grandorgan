import * as T from 'three'
import { black } from '../instrument/spec.ts'
import type { Key } from '../instrument/action.ts'
import { deskOrigin } from './scale.ts'

const V = T.Vector3
type Point = T.Vector3
type Ring = [z: number, width: number, height: number, y?: number, x?: number]
const material = (color: number, roughness = 0.58) => new T.MeshStandardMaterial({ color, roughness })
const skin = material(0xb77a5c),
  nail = material(0xd49b82, 0.38),
  coat = material(0x1d1e22),
  linen = material(0xe1ddce),
  leather = material(0x271d1b, 0.29),
  sole = material(0x0f0d0e)
function surface(group: T.Group, geo: T.BufferGeometry, mat: T.Material) {
  const mesh = new T.Mesh(geo, mat)
  mesh.castShadow = true
  mesh.receiveShadow = true
  group.add(mesh)
  return mesh
}
// Loft cross sections along the distal-to-proximal axis. The same indexed
// surface can be re-posed for a curled finger without a seam at each joint.
function loft(parent: T.Group, mat: T.Material, profile: Ring[], segments = 20) {
  const geo = new T.BufferGeometry(),
    index: number[] = []
  const pos = new T.BufferAttribute(new Float32Array(3 * segments * profile.length), 3)
  geo.setAttribute('position', pos)
  for (let i = 1; i < profile.length; i++)
    for (let j = 0; j < segments; j++) {
      const a = (i - 1) * segments + j,
        b = (i - 1) * segments + ((j + 1) % segments)
      index.push(a, b, a + segments, b, b + segments, a + segments)
    }
  for (let j = 1; j < segments - 1; j++) {
    const end = (profile.length - 1) * segments
    index.push(0, j + 1, j, end, end + j, end + j + 1)
  }
  geo.setIndex(index)
  const mesh = surface(parent, geo, mat)
  function shape(fn?: (z: number, i: number) => Point) {
    const points = profile.map(([z, , , y = 0, x = 0], i) => (fn ? fn(z, i) : new V(x, y, z)))
    for (const [i, [, width, height]] of profile.entries()) {
      const axis = points[Math.min(points.length - 1, i + 1)]
        .clone()
        .sub(points[Math.max(i - 1, 0)])
        .normalize()
      const right = new V(0, 1, 0).cross(axis).normalize(),
        up = axis.cross(right)
      const p = points[i]
      for (let j = 0; j < segments; j++) {
        const angle = (j * 2 * Math.PI) / segments
        const x = width * Math.cos(angle),
          y = height * Math.sin(angle)
        pos.setXYZ(
          i * segments + j,
          p.x + x * right.x + y * up.x,
          p.y + x * right.y + y * up.y,
          p.z + x * right.z + y * up.z,
        )
      }
    }
    pos.needsUpdate = true
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
  }
  shape()
  return { mesh, shape }
}
const separate = (keys: Key[], splitManuals: boolean) => {
  const ordered = keys.filter((k) => k.manual !== 'Pedal').sort((a, b) => a.midi - b.midi)
  if (splitManuals) {
    const right = (k: Key) => k.manual === 'Swell' || k.manual === 'Solo'
    return [ordered.filter((k) => !right(k)), ordered.filter(right)]
  }
  // Choose a split that fits the chord in two hands. Keep adjacent
  // notes on one hand when only a single contrapuntal voice is present.
  let split = 0,
    least = Infinity
  for (let n = 0; n <= ordered.length; n++) {
    const span = (notes: Key[], home: number) => {
      if (!notes.length) return 0
      const lo = notes[0].midi,
        hi = notes.at(-1)!.midi
      return (
        10 +
        Math.abs((hi + lo) / 2 - home) +
        Math.max(0, hi - lo - 8) ** 2 * 3 +
        Math.max(0, notes.length - 5) * 500
      )
    }
    const cost = span(ordered.slice(0, n), 54) + span(ordered.slice(n), 71)
    if (cost < least) {
      least = cost
      split = n
    }
  }
  return [ordered.slice(0, split), ordered.slice(split)]
}
const fingers = [-0.126, -0.055, 0, 0.053, 0.104]
// Preserve both the hand and the finger on every tie. A split rule
// supplies a preference for new notes, while already occupied fingers
// constrain the choice. Keys retain object identity across score frames.
export function allocate(keys: Key[], previous: Map<Key, number>, splitManuals: boolean) {
  const next = new Map<Key, number>()
  const held = new Set<number>()
  const parts = separate(keys, splitManuals)
  for (const k of keys) {
    const slot = previous.get(k)
    if (slot !== undefined) {
      next.set(k, slot)
      held.add(slot)
    }
  }
  for (const [side, part] of parts.entries()) {
    if (!part.length) continue
    const lo = part[0].midi,
      hi = part.at(-1)!.midi
    const centre = (lo + hi) / 2
    for (const k of part) {
      if (next.has(k)) continue
      let cost = Infinity,
        best = -1
      for (let index = 0; index < 10; index++) {
        if (held.has(index)) continue
        const i = index % 5,
          right = index >= 5
        const offset = (k.midi - centre) * 0.033 * (right ? 1 : -1)
        let penalty =
          Math.abs(offset - fingers[i]) +
          (i === 0 && black(k.midi) ? 0.047 : 0) +
          (Number(right) !== side ? 12 : 0)
        for (const [other, slot] of next) {
          if (slot >= 5 !== right) continue
          if ((other.midi - k.midi) * (slot - index) * (right ? 1 : -1) < 0) penalty += 1
        }
        if (penalty < cost) {
          cost = penalty
          best = index
        }
      }
      if (best >= 0) {
        held.add(best)
        next.set(k, best)
      }
    }
  }
  return next
}
export function performer(keys: T.Mesh[]) {
  let slots = new Map<Key, number>(),
    splitManuals = false
  const group = new T.Group(),
    upper = new T.Group(),
    lower = new T.Group()
  group.add(upper, lower)
  const lookup = new Map(keys.map((k) => [k.userData.manual + k.userData.midi, k]))
  const find = (k: Key) => lookup.get(k.manual + k.midi)!
  function hand(side: number) {
    const wrist = new T.Group()
    upper.add(wrist)
    const home = find({ manual: 'Great', midi: side < 0 ? 53 : 72 })
    const centre = home.position.clone()
    centre.z += 0.108
    const palm: Ring[] = [
      [0.085, 0.021, 0.018, 0.094],
      [0.098, 0.068, 0.03, 0.103],
      [0.123, 0.092, 0.039, 0.113],
      [0.157, 0.106, 0.047, 0.116],
      [0.2, 0.104, 0.053, 0.116],
      [0.248, 0.094, 0.057, 0.125, -0.009 * side],
      [0.289, 0.082, 0.049, 0.135, -0.006 * side],
      [0.343, 0.075, 0.047, 0.136],
      [0.416, 0.083, 0.058, 0.135],
    ]
    loft(wrist, skin, palm, 32)
    const sleeve = loft(upper, coat, [
      [0, 0.105, 0.09],
      [0.019, 0.11, 0.098],
      [0.14, 0.121, 0.111],
      [0.23, 0.136, 0.129],
      [0.55, 0.149, 0.14],
      [0.79, 0.154, 0.146],
      [1, 0.175, 0.15],
    ])
    const cuff = loft(wrist, linen, [
      [0.329, 0.088, 0.073, 0.136],
      [0.334, 0.093, 0.079, 0.136],
      [0.361, 0.097, 0.082, 0.136],
      [0.394, 0.099, 0.087, 0.136],
    ])
    cuff.mesh.rotation.y = side * 0.012
    const finger = fingers.map((x, i) => {
      const w = [0.025, 0.0228, 0.023, 0.021, 0.019][i]
      const rings: Ring[] = [
        [0, 0.16, 0.17],
        [0.027, 0.64, 0.67],
        [0.071, 0.96, 0.92],
        [0.134, 1, 0.92],
        [0.208, 0.91, 0.92],
        [0.26, 0.95, 0.94],
        [0.32, 1, 0.95],
        [0.51, 0.97, 0.96],
        [0.59, 1.08, 1.04],
        [0.65, 1.08, 1.02],
        [0.82, 1.07, 1.08],
        [1, 1.13, 1.22],
      ]
      const digit = loft(
        wrist,
        skin,
        rings.map(([u, a, b]) => [u, a * w, b * w]),
        14,
      )
      const plate = surface(wrist, new T.SphereGeometry(1, 14, 9), nail)
      plate.scale.set(0.62 * w, 0.19 * w, 0.015)
      const root = new V(
        side * (i === 0 ? -0.077 : x * 0.79),
        i === 0 ? 0.081 : 0.111,
        i === 0 ? 0.229 : i === 4 ? 0.169 : 0.143,
      )
      const tip = new V(side * x, 0.067, 0)
      return (key: T.Mesh | undefined, dt: number) => {
        const aim = key
          ? key.position.clone().sub(wrist.position)
          : new V(
              side * x,
              0.066 + [0.003, 0.004, 0.002, 0.008, 0.006][i],
              [0.093, 0.005, -0.012, 0.008, 0.047][i],
            )
        if (key) {
          const sharp = black(key.userData.midi)
          aim.y += (sharp ? 0.031 : 0.019) + w * 0.91
          aim.z += sharp ? 0.055 : i === 0 ? 0.15 : 0.114
        }
        tip.lerp(aim, 1 - Math.exp(-dt * (key ? 69 : 29)))
        const arch = i === 0 ? 0.013 : 0.033 + 0.019 * Number(!key)
        const at = (t: number) =>
          tip
            .clone()
            .lerp(root, t)
            .add(new V(0, 4 * arch * t * (1 - t), 0))
        digit.shape(at)
        const direction = at(0.24).sub(tip).normalize()
        const top = direction
          .clone()
          .cross(new V(0, 1, 0).cross(direction))
          .normalize()
        plate.position.copy(at(0.136)).addScaledVector(top, w * 0.89)
        plate.quaternion.setFromUnitVectors(new V(0, 0, 1), direction)
      }
    })
    return (notes: Key[], future: Key[], dt: number) => {
      const current = notes.map(find)
      const targets = current.length ? current : future.map(find)
      const active = !!current.length
      if (targets.length) {
        const left = targets[0].position,
          right = targets.at(-1)!.position
        const aim = (left.x + right.x) / 2
        const spacing = right.x - left.x
        // Small intervals are reached with the fingers alone.
        const reach = Math.max(0, 0.055 - spacing * 0.33)
        centre.x = T.MathUtils.clamp(centre.x, aim - reach, aim + reach)
        const ref = targets[0],
          sharp = black(ref.userData.midi)
        centre.y = ref.userData.y - (sharp ? 0.031 : 0) + (active ? 0 : 0.029)
        centre.z = ref.position.z + (sharp ? 0.073 : 0) + 0.108
      }
      wrist.position.lerp(centre, 1 - Math.exp(-dt * (active ? 34 : 20)))
      const occupied = new Map<number, T.Mesh>()
      for (const k of notes) occupied.set(slots.get(k)! % 5, find(k))
      finger.forEach((pose, i) => pose(occupied.get(i), dt))
      const a = wrist.position.clone().add(new V(0, 0.132, 0.365)),
        b = new V(side * 0.565, 2.01, deskOrigin + 2.95)
      sleeve.shape((t) =>
        a
          .clone()
          .lerp(b, t)
          .add(new V(0, -0.095 * t * (1 - t), 0)),
      )
    }
  }
  function foot(side: number) {
    const shoe = new T.Group()
    lower.add(shoe)
    const leg = loft(lower, coat, [
      [0, 0.136, 0.14],
      [0.09, 0.144, 0.149],
      [0.17, 0.139, 0.14],
      [0.44, 0.151, 0.15],
      [0.86, 0.159, 0.164],
      [1, 0.17, 0.172],
    ])
    loft(shoe, sole, [
      [-0.095, 0.035, 0.009],
      [-0.065, 0.084, 0.018],
      [0.04, 0.112, 0.019],
      [0.216, 0.108, 0.018],
      [0.38, 0.085, 0.017, 0.026],
      [0.53, 0.087, 0.027, 0.012],
      [0.59, 0.075, 0.021, 0.012],
    ])
    loft(shoe, leather, [
      [-0.09, 0.028, 0.012, 0.032],
      [-0.065, 0.082, 0.034, 0.047],
      [0.052, 0.109, 0.047, 0.063],
      [0.134, 0.105, 0.055, 0.071],
      [0.238, 0.094, 0.076, 0.093],
      [0.35, 0.091, 0.116, 0.14],
      [0.51, 0.089, 0.11, 0.144],
      [0.578, 0.081, 0.084, 0.12],
      [0.589, 0.065, 0.063, 0.11],
    ])
    for (let i = 0; i < 5; i++) {
      const lace = surface(shoe, new T.CapsuleGeometry(0.004, 0.097, 3, 6), sole)
      lace.rotation.z = 1.57
      lace.position.set(0, 0.165 + i * 0.018, 0.24 + i * 0.022)
    }
    const centre = new V(side * 0.39, 0.41, deskOrigin + 1.28)
    shoe.rotation.y = -0.16 * side
    return (k: Key | undefined, dt: number) => {
      if (k) {
        const key = find(k)
        centre.copy(key.position)
        centre.y += (black(k.midi) ? 0.066 : 0.032) + 0.018
        centre.z += black(k.midi) ? 0.099 : 0.081
      } else centre.y = Math.max(0.435, centre.y)
      shoe.position.lerp(centre, 1 - Math.exp(-dt * 21))
      shoe.rotation.x = k ? -0.037 : -0.124
      const ankle = shoe.localToWorld(new V(0, 0.196, 0.453))
      group.worldToLocal(ankle)
      const knee = new V(0.407 * side, 1.68, deskOrigin + 2.48)
      leg.shape((t) =>
        ankle
          .clone()
          .lerp(knee, t)
          .add(new V(0, 0, 0.04 * t * (1 - t))),
      )
    }
  }
  const hands = [hand(-1), hand(1)],
    shoes = [foot(-1), foot(1)]
  group.visible = false
  let playing: Key[] = [],
    future: Key[] = []
  let elapsed = 0,
    wasPedal = false
  function update(keys: Key[], preview: Key[], separateManuals = false) {
    splitManuals = separateManuals
    slots = allocate(keys, slots, splitManuals)
    playing = keys
    future = preview
    elapsed = 0
  }
  function advance(visible: boolean, dt: number, pedal = false) {
    upper.visible = !pedal
    lower.visible = pedal
    const changed = group.visible !== visible || wasPedal !== pedal
    wasPedal = pedal
    group.visible = visible
    if (!visible || (!changed && elapsed > 0.5)) return changed
    const now: Key[][] = [[], []],
      next = separate(future, splitManuals)
    for (const [key, slot] of slots) now[slot < 5 ? 0 : 1].push(key)
    for (const h of now) h.sort((a, b) => a.midi - b.midi)
    const bass = playing.filter((k) => k.manual === 'Pedal').sort((a, b) => a.midi - b.midi)
    const start = changed ? 1 : dt
    if (!pedal) hands.forEach((pose, i) => pose(now[i], next[i], start))
    const right = bass.length === 1 && bass[0].midi >= 51
    if (pedal) shoes[0](right ? undefined : bass[0], start)
    if (pedal) shoes[1](right ? bass[0] : bass[1], start)
    elapsed += dt
    return true
  }
  return { group, update, advance }
}

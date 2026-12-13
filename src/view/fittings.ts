import * as T from 'three'
import { Builder, surface, type XYZ } from './builder.ts'

function relief(vertices: number[], triangles: number[]) {
  const shape = new T.BufferGeometry()
  shape.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  shape.setIndex(triangles)
  shape.computeVertexNormals()
  return shape
}

// The crown of the backrest is higher in the centre and wraps slightly
// forward at the shoulders. The same padded profile makes the folded seat.
function cushion() {
  const p: number[] = [],
    t: number[] = []
  const section = [
    [-1, -0.45],
    [-0.86, -1],
    [0, -1],
    [0.86, -1],
    [1, -0.45],
    [1, 0.46],
    [0.85, 1],
    [0, 1],
    [-0.85, 1],
    [-1, 0.46],
  ]
  const profile = [
    [-0.5, 0.4, 0.24],
    [-0.42, 0.476, 0.43],
    [0.29, 0.5, 0.48],
    [0.429, 0.44, 0.32],
    [0.47, 0.36, 0.15],
  ]
  for (const [y, w, d] of profile) {
    const start = p.length / 3
    for (const [x, z] of section) {
      const a = p.length / 3,
        b = a + 1 === start + section.length ? start : a + 1
      p.push(x * w, y + (y > 0 ? 0.035 - 0.087 * x * x : 0), z * d - 0.18 * x * x)
      if (start) t.push(a - 10, a, b, a - 10, b, b - 10)
    }
  }
  for (let j = 1; j < 9; j++) t.push(0, j, j + 1, 40, 41 + j, 40 + j)
  return relief(p, t)
}

// Pleat lines converge at the tie, then open into a shallow fan at the hem.
function drape() {
  const p: number[] = [],
    t: number[] = []
  for (const [y, width] of [
    [-0.5, 0.64],
    [-0.32, 0.41],
    [-0.19, 0.28],
    [-0.05, 0.54],
    [0.22, 0.87],
    [0.5, 1],
  ]) {
    const start = p.length / 3
    for (let i = 0; i <= 20; i++) {
      const u = i / 20,
        wave = Math.sin(u * 10 * Math.PI)
      p.push(width * u - 0.5, y, 0.39 * wave * (0.42 + 0.58 * width) + 0.11 * Math.sin(3.14 * u))
      const a = start + i
      if (start && i) t.push(a - 22, a - 21, a, a - 22, a, a - 1)
    }
  }
  return relief(p, t)
}

// Cast openwork in the loggia fronts. Rounded quadrilobes share one mould.
function quatrefoil() {
  const p: number[] = [],
    t: number[] = []
  for (let i = 0; i < 24; i++) {
    const angle = (i * Math.PI) / 12,
      r = 0.398 + 0.073 * Math.cos(4 * angle)
    for (const [rad, z] of [
      [r - 0.107, 0],
      [r - 0.048, 0.5],
      [r, 0],
    ])
      p.push(rad * Math.cos(angle), rad * Math.sin(angle), z)
    const j = 3 * i,
      k = 3 * ((i + 1) % 24)
    t.push(j, j + 1, k + 1, j, k + 1, k, j + 1, j + 2, k + 2, j + 1, k + 2, k + 1)
  }
  return relief(p, t)
}

const moulds = { cushion: cushion(), drape: drape(), quatrefoil: quatrefoil() }
type Profile = keyof typeof moulds

export class HallBuilder extends Builder {
  // The fan-shaped orchestral rostra are made of non-rectangular boards.
  // Weld each group of like-coloured boards into one static mesh.
  private boards = new Map<string, { points: number[]; faces: number[] }>()
  board(colour: string, a: XYZ, b: XYZ, c: XYZ, d: XYZ) {
    if (!this.boards.has(colour)) this.boards.set(colour, { points: [], faces: [] })
    const { points, faces } = this.boards.get(colour)!
    const i = points.length / 3
    points.push(...a, ...b, ...c, ...d)
    faces.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  private fittings = new Map<Profile, { pose: T.Matrix4; colour: T.Color }[]>()
  detail(shape: Profile, colour: string, at: XYZ, size: XYZ, pitch = 0) {
    const pose = new T.Matrix4()
      .makeRotationX(pitch)
      .scale(new T.Vector3(...size))
      .setPosition(...at)
    if (!this.fittings.has(shape)) this.fittings.set(shape, [])
    this.fittings.get(shape)!.push({ pose: pose.premultiply(this.basis), colour: new T.Color(colour) })
  }
  override finish() {
    const group = super.finish()
    for (const [shape, entries] of this.fittings) {
      const cloth = shape !== 'quatrefoil'
      const material = surface(cloth ? 5 : 3)
      if (shape === 'drape') material.side = T.DoubleSide
      const mesh = new T.InstancedMesh(moulds[shape], material, entries.length)
      entries.forEach(({ pose, colour }, i) => {
        mesh.setMatrixAt(i, pose)
        mesh.setColorAt(i, colour)
      })
      mesh.name = shape
      group.add(mesh)
    }
    if (this.boards.size) {
      const material = surface(1)
      for (const [colour, { points, faces }] of this.boards) {
        const mesh = new T.InstancedMesh(relief(points, faces), material, 1)
        mesh.setColorAt(0, new T.Color(colour))
        mesh.name = 'rostrum'
        group.add(mesh)
      }
    }
    return group
  }
}

import * as T from 'three'
import { Builder, brass, gold, pale } from './builder.ts'

// The short return walls flanking the case share the hall's radial frames.
// The lower panels join the box fronts, the top frieze joins the arcade.
export function panels(b: Builder, w: number) {
  const ivory = '#f6e2bb',
    stone = '#d7ba8e',
    taupe = '#956e4b',
    shade = '#573223'
  const leftRight = [-1, 1]
  const width = (depth: number) => w * (1 - depth / 29)
  function band(y: number) {
    for (const [dy, h, z, d, colour] of [
      [-0.18, 0.12, 0.305, 0.32, taupe],
      [-0.1, 0.064, 0.435, 0.238, ivory],
      [-0.035, 0.058, 0.401, 0.22, shade],
      [0.047, 0.103, 0.434, 0.302, stone],
      [0.132, 0.07, 0.554, 0.214, ivory],
      [0.184, 0.034, 0.541, 0.15, gold],
    ] as const)
      b.bar(colour, 0, y + dy, z, width(z), h, d)
    for (let i = -8; i <= 8; i++) b.bar(ivory, i * 0.26, y + 0.017, 0.596, 0.135, 0.126, 0.092)
  }
  function panel(x: number, y: number, w: number, h: number, colour: string) {
    const profile = Math.min(1, w / 1.28)
    b.bar(shade, x, y, 0.267, w, h, 0.112)
    b.bar(colour, x, y, 0.312, w - 0.344 * profile, h - 0.344 * profile, 0.057, 5)
    // Projecting ogee mouldings. The fine gilded inner bead is set back.
    for (const [inset, breadth, depth, paint] of [
      [0, 0.085, 0.453, ivory],
      [0.067, 0.054, 0.412, taupe],
      [0.112, 0.058, 0.397, stone],
      [0.168, 0.026, 0.379, ivory],
      [0.236, 0.02, 0.353, gold],
    ] as const) {
      for (const s of leftRight) {
        const a = w / 2 - inset * profile,
          c = h / 2 - inset * profile,
          thickness = breadth * profile
        b.bar(paint, x + s * a, y, depth, thickness, 2 * c + thickness, 0.074)
        b.bar(paint, x, y + s * c, depth, 2 * a - thickness, thickness, 0.074)
      }
    }
    if (w > 1.2) {
      for (const s of leftRight)
        for (const t of leftRight) {
          const cx = x + s * (w / 2 - 0.331),
            cy = y + t * (h / 2 - 0.331)
          b.add('box', gold, [cx, cy, 0.362], [0.109, 0.109, 0.031], 3, [0, 0, Math.PI / 4])
          b.add('bead', ivory, [cx, cy, 0.394], [0.052, 0.052, 0.036])
        }
    }
  }
  b.bar(stone, 0, 8.858, 0.071, w, 11.592, 0.317)
  for (let j = 0; j < 3; j++) {
    const y = 3.2 + 3.05 * j
    band(y)
    for (const side of leftRight) {
      const x = side * (w / 2 - 0.211)
      b.bar(taupe, x, y + 1.568, 0.287, 0.376, 2.756, 0.25)
      b.bar(ivory, x, y + 1.568, 0.414, 0.288, 2.684, 0.16)
      for (let k = -1; k <= 1; k++) b.bar('#af8d67', x + 0.072 * k, y + 1.495, 0.497, 0.03, 2.124, 0.027)
      for (const cap of [0.336, 2.669]) {
        b.bar(stone, x, y + cap, 0.443, 0.349, 0.175, 0.249)
        b.bar(ivory, x, y + cap + 0.08, 0.517, 0.407, 0.067, 0.207)
      }
    }
    if (j === 0) {
      for (let k = -1; k <= 1; k++) panel(k * 1.231, y + 1.523, 1.087, 2.089, '#781c27')
    } else if (j === 1) {
      panel(0, y + 1.51, 1.934, 2.188, '#90303b')
      for (const k of leftRight) panel(k * 1.431, y + 1.51, 0.651, 2.188, '#751825')
    } else panel(0, y + 1.53, 3.544, 2.221, '#811725')
  }
  band(12.35)
  b.bar('#b0926a', 0, 13.512, 0.337, w - 0.078, 1.682, 0.299)
  for (const y of [12.816, 14.158]) {
    b.bar(taupe, 0, y, 0.435, width(0.435), 0.252, 0.245)
    for (const s of leftRight) b.bar(ivory, 0, y + s * 0.103, 0.543, width(0.543), 0.074, 0.143)
  }
  for (let i = -2; i <= 2; i++) {
    const x = i * 0.886
    b.bar('#825e43', x, 13.487, 0.479, 0.77, 0.811, 0.071)
    b.add('ring', stone, [x, 13.487, 0.522], [0.336, 0.335, 0.626])
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4
      b.add(
        'bead',
        k % 2 ? stone : ivory,
        [x + 0.178 * Math.cos(a), 13.487 + 0.178 * Math.sin(a), 0.562],
        [0.279, 0.103, 0.113],
        0,
        [0, 0, a],
      )
    }
    b.add('bead', gold, [x, 13.487, 0.607], [0.164, 0.164, 0.129], 3)
  }
  band(14.445)
}

// A mouth connects a circular toe cone to the resonator. Coordinates are in
// pipe diameters, with the lower lip at y=0. The front sector stays open.
function mouthSurface() {
  const vertices: number[] = [],
    faces: number[] = []
  const angle = (2 * Math.PI) / 36
  const plane = 0.5 * Math.cos(4 * angle)
  function panel(first: number, end: number, profile: (i: number) => [number, number, number][]) {
    const count = profile(first).length
    for (let i = first; i <= end; ++i) {
      const index = vertices.length / 3
      for (const [j, [height, radius, flatten]] of profile(i).entries()) {
        const z = radius * Math.cos(i * angle)
        vertices.push(radius * Math.sin(i * angle), height, z - flatten * (z - plane))
        if (i === first || !j) continue
        const k = index + j
        faces.push(k - count - 1, k - 1, k, k - count - 1, k, k - count)
      }
    }
  }
  const back = (): [number, number, number][] => [
    [-0.26, 0.48, 0],
    [0, 0.5, 0],
    [0.92, 0.5, 0],
  ]
  panel(4, 32, back)
  panel(-4, 4, () => [
    [-0.26, 0.48, 0],
    [0, 0.5, 1],
  ])
  // The hammered shield narrows to a point above the horizontal cutting edge.
  panel(-4, 4, (i) => {
    const peak = 0.29 + 0.53 * (1 - Math.abs(i) / 4)
    return [
      [0.19, 0.5, 1],
      [0.208, 0.5, 0.886],
      [peak - 0.021, 0.5, 0.095],
      [peak, 0.5, 0],
      [0.92, 0.5, 0],
    ]
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  g.setIndex(faces)
  g.computeVertexNormals()
  return g
}

// The velvet has broad, taut folds across the middle. The ends are gathered
// into swags. The gold cord follows the same continuous hem as the cloth.
function curtain(b: Builder) {
  const vertices: number[] = [],
    faces: number[] = []
  const nx = 360,
    ny = 54
  for (let i = 0; i <= nx; ++i) {
    const x = (i / nx - 0.5) * 19.16
    const ax = Math.abs(x),
      t = Math.max(0, (ax - 6.52) / 3.06)
    const sag = Math.sin(Math.PI * t)
    const y0 = 15.53 + 0.18 * (ax / 9.58) ** 2 + 0.52 * t - 0.26 * sag
    const relief = Math.min(1, t * 9)
    const z0 = 2.52 + 0.023 * Math.cos(x * 3.6) + 0.04 * Math.cos(x * 13.5)
    for (let j = 0; j <= ny; ++j) {
      const v = j / ny
      const y = y0 + (18.37 - y0) * v
      const folds = Math.cos((v * 4.7 + 0.42 * sag) * Math.PI * 2)
      const z = z0 + 0.009 * Math.sin(38 * x + v * 1.67) + relief * (0.11 * folds - 0.045 * folds ** 2)
      vertices.push(x, y, z)
      if (i && j) {
        const k = i * (ny + 1) + j
        faces.push(k - ny - 2, k - 1, k, k - ny - 2, k, k - ny - 1)
      }
      if (!j) {
        b.add('bead', i % 3 ? gold : pale, [x, y - 0.018, z + 0.023], [0.086, 0.093, 0.071], 3)
        if (i % 2 === 0)
          b.add('taper', brass, [x, y - 0.095, z + 0.027], [0.049, 0.126, 0.026], 3, [Math.PI, 0, 0])
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  g.setIndex(faces)
  g.computeVertexNormals()
  return g
}

// Use the same batched material as the rest of the case, including the
// reflected auditorium on the hammered metal. One draw per custom profile.
export function prospectSurfaces(b: Builder) {
  const dies: T.Matrix4[] = []
  return {
    mouth(x: number, y: number, z: number, d: number) {
      dies.push(new T.Matrix4().makeScale(d, d, d).setPosition(x, y, z))
    },
    finish() {
      const velvet = curtain(b)
      // A backing for the drape in views from below and from the sides.
      b.bar('#350912', 0, 17.26, 2.249, 19.13, 2.09, 0.19, 5)
      const group = b.finish()
      function attach(g: T.BufferGeometry, matrices: T.Matrix4[], colour: string, kind: number) {
        const source = group.children.find(
          (child) => child instanceof T.InstancedMesh && child.material.uniforms.kind.value === kind,
        ) as T.InstancedMesh
        const mesh = new T.InstancedMesh(g, source.material, matrices.length)
        const tint = new T.Color(colour)
        matrices.forEach((m, i) => {
          mesh.setMatrixAt(i, m)
          mesh.setColorAt(i, tint)
        })
        group.add(mesh)
      }
      attach(mouthSurface(), dies, '#e1dfd8', 2)
      attach(velvet, [new T.Matrix4()], '#600d1c', 5)
      return group
    },
  }
}

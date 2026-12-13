import { panels } from './prospect.ts'
import { canopy } from './ceiling.ts'
import { HallBuilder } from './fittings.ts'
import { oak, gold, pale, brass, ebony, type XYZ } from './builder.ts'
import { hall, hallCentre, caseScale, stageLevel } from './scale.ts'
import { stairCount, stairStart, stairEnd, walkHeight, stallsLevel, aisle } from './walk.ts'

export function auditorium() {
  let b = new HallBuilder()
  const red = '#bc1630',
    shadow = '#410c17',
    plaster = '#d0ae7d',
    creamStripe = '#f5dfb3'
  const sectors = 40,
    bayAngle = (2 * Math.PI) / sectors
  const span = (z: number) => 2 * (29 - z) * Math.tan(bayAngle / 2)
  const firstBox = 3.2,
    rise = 3.05,
    upper = firstBox + 3 * rise
  // The floor chairs are upholstered in dark fabric with a gilt frame,
  // the fixed banks in scarlet velvet with a timber arm cap.
  function seat(x: number, y: number, z: number, spacing = 0.71, arena = false) {
    const width = Math.min(0.555, spacing - 0.072)
    const dye = arena ? '#2d1117' : Math.sin(79 * x + 44 * y + 5 * z) > 0.3 ? '#a5142c' : red
    b.detail('cushion', dye, [x, y + 0.6, z + 0.044], [width, 0.596, 0.146], 0.119)
    b.detail(
      'cushion',
      arena ? '#30141b' : '#8d0e25',
      [x, y + 0.468, z - 0.136],
      [width * 0.95, 0.436, 0.118],
      -0.204,
    )
    const metal = arena ? '#c79c51' : '#722c24'
    for (const s of [-1, 1]) {
      const u = x + s * (width / 2 + 0.012)
      b.add('box', metal, [u, y + 0.274, z - 0.04], [0.031, 0.568, 0.057], arena ? 3 : 1, [0.23, 0, 0])
      b.bar(metal, u, y + 0.539, z - 0.088, 0.048, 0.045, 0.346, arena ? 3 : 1)
      if (arena) b.add('box', metal, [u, y + 0.682, z + 0.052], [0.025, 0.362, 0.026], 3, [0.119, 0, 0])
    }
    if (arena) {
      b.bar(gold, x, y + 0.861, z + 0.097, width + 0.036, 0.028, 0.042, 3)
      b.bar('#a88547', x, y + 0.709, z + 0.138, 0.083, 0.049, 0.018, 3)
    }
  }
  function cornice(y: number, z: number) {
    const w = span(z) + 0.022
    b.bar(ebony, 0, y + 0.289, z, w, 0.575, 0.14)
    for (const h of [0.019, 0.551]) b.bar(gold, 0, y + h, z + 0.067, w, 0.043, 0.056, 3)
    for (let i = -4; i <= 4; i++) {
      const x = (i * w) / 9
      b.detail('quatrefoil', gold, [x, y + 0.287, z + 0.085], [w / 8.5, 0.486, 0.078])
      b.add('box', creamStripe, [x, y + 0.286, z + 0.107], [0.081, 0.081, 0.039], 3, [0, 0, Math.PI / 4])
      b.bar(brass, x + w / 18, y + 0.286, z + 0.069, 0.04, 0.059, 0.051, 3)
    }
    b.bar(creamStripe, 0, y - 0.069, z - 0.037, w, 0.136, 0.251)
    b.bar(plaster, 0, y + 0.624, z - 0.013, w, 0.103, 0.191)
    b.bar('#761627', 0, y + 0.715, z, w, 0.09, 0.201, 5)
  }
  function gallery(y: number, sector: number) {
    // The loggias are deep rooms with a curtain at the rear and a
    // separately tied pair at the opening, under a lit soffit.
    const w = span(0)
    b.bar('#330912', 0, y + 1.51, 0, w + 0.08, 3.06, 0.18)
    for (let i = -6; i <= 6; i++) {
      b.bar(
        i % 2 ? '#6c1020' : '#520e19',
        (i * w) / 13,
        y + 1.55,
        0.117,
        w / 12,
        2.88,
        0.13 + 0.046 * (i % 2),
      )
    }
    b.bar(oak, 0, y, 1, w, 0.25, 2.03, 1)
    b.bar('#890f20', 0, y + 0.155, 1.02, w, 0.118, 1.93, 5)
    for (const s of [-1, 1]) {
      const x = s * 1.911
      b.bar('#521821', s * 2.1, y + 1.57, 0.934, 0.16, 2.97, 1.7)
      b.bar('#321a15', x, y + 1.54, 1.644, 0.151, 2.79, 0.26)
      b.add('round', plaster, [x, y + 1.64, 1.808], [0.094, 2.39, 0.105])
      for (const h of [0.847, 2.671, 2.834]) b.bar(gold, x, y + h, 1.805, 0.18, 0.085, 0.19, 3)
      b.frame([x - s * 0.648, y + 1.69, 1.444], s === 1 ? Math.PI : 0, () => {
        b.detail('drape', sector % 3 ? '#ce1633' : '#b9162f', [0, 0, 0], [1.19, 2.36, 0.22])
      })
      b.bar(gold, x - s * 0.232, y + 1.244, 1.575, 0.388, 0.072, 0.069, 3)
      b.bar(gold, x - s * 0.314, y + 1.105, 1.578, 0.027, 0.269, 0.032, 3)
      b.add('taper', gold, [x - s * 0.314, y + 0.969, 1.58], [0.094, 0.144, 0.081], 3, [Math.PI, 0, 0])
    }
    b.bar('#402419', 0, y + 2.837, 1.144, w - 0.09, 0.194, 1.85, 1)
    b.bar(gold, 0, y + 2.746, 1.813, w - 0.22, 0.055, 0.121, 3)
    b.bar('#ffbe64', 0, y + 2.726, 1.785, w * 0.828, 0.038, 0.105, 4)
    for (let k = -2; k <= 2; k++)
      b.add('bead', '#ffcd7a', [k * 0.78, y + 2.706, 1.728], [0.105, 0.087, 0.093], 4)
    cornice(y, 2.084)
    b.frame([0, y + 0.215, 1.089], Math.PI, () => {
      for (let i = -2; i <= 2; i++) seat(i * 0.628, 0, 0, 0.628)
    })
  }
  // Each tier is a fan. Use the actual width at the seat radius to avoid
  // overlaps, with a wider aisle between blocks and illuminated stair noses.
  function bank(sector: number, amphitheatre: boolean) {
    const rows = amphitheatre ? 5 : 12,
      tread = amphitheatre ? 0.648 : 0.799
    const rise = amphitheatre ? 0.461 : 0.353
    const first = amphitheatre ? 1.686 : 2.7
    const aisle = sector % 3 === 2
    for (let j = 0; j < rows; j++) {
      const y = (amphitheatre ? 14.829 : 2.882) - rise * j
      const z = first + tread * j,
        w = span(z)
      const step = aisle ? 0.824 : 0
      const usable = w - step
      const n = Math.floor(usable / 0.605)
      const spacing = usable / n
      const height = amphitheatre ? y - upper + 0.149 : y - stallsLevel / caseScale.y
      b.bar(shadow, 0, y - height / 2, z, w + 0.083, height, tread + 0.09)
      b.bar('#7c0f24', 0, y - 0.059, z, w + 0.075, 0.129, tread + 0.066, 5)
      b.frame([-step / 2, y, z - 0.137], Math.PI, () => {
        for (let k = 0; k < n; k++) seat((k - (n - 1) / 2) * spacing, 0, 0, spacing)
      })
      if (aisle) {
        const x = (w - step) / 2
        b.bar('#8d1425', x, y + rise / 4, z - tread / 4, step, rise / 2, tread / 2, 5)
        b.bar('#ffc06d', x, y + rise / 2 - 0.046, z + 0.01, step * 0.61, 0.028, 0.04, 4)
        if (j + 1 < rows) {
          b.add('box', brass, [x - step / 2, y + 0.505, z], [0.035, 0.953, 0.035], 3)
          b.beam(
            gold,
            [x - step / 2, y + 0.96, z],
            [x - step / 2 - tread * Math.tan(bayAngle / 2), y + 0.96 - rise, z + tread],
            0.04,
          )
        }
      }
    }
    if (amphitheatre) {
      cornice(upper, 4.66)
      b.bar(gold, 0, upper + 0.99, 4.634, span(4.63), 0.052, 0.054, 3)
      for (let k = -3; k <= 3; k++) b.bar(brass, k * 0.55, upper + 0.854, 4.619, 0.031, 0.255, 0.041, 3)
    } else {
      // A continuous red arena wall with an access light at each stair.
      const z = 12.018,
        w = span(z)
      b.bar('#6e1220', 0, -1.089, z, w + 0.05, 0.85, 0.18, 5)
      b.bar('#911525', 0, -0.681, z, w + 0.032, 0.129, 0.224, 5)
      b.bar(gold, 0, -0.754, z + 0.094, w, 0.023, 0.068, 3)
      if (aisle) b.bar('#ffcf83', 0, -0.993, z + 0.101, 0.54, 0.125, 0.083, 4)
    }
  }
  b.add('round', '#7a1123', [0, stallsLevel - 0.25, hallCentre], [hall.width + 1, 0.5, hall.length + 1])
  // The flat organ landing and seven orchestra terraces share the height
  // function used for walking. Only the wings curve, leaving the central
  // five metres either side of the player perpendicular to the path.
  b.bar(oak, 0, (stageLevel + stallsLevel) / 2, 2.975, 32, stageLevel - stallsLevel, 5.95, 1)
  for (let j = 0; j < 32; j++)
    b.bar(j % 3 ? '#965733' : '#884524', 0, stageLevel - 0.014, (j + 0.5) * 0.186, 31.99, 0.032, 0.184, 1)
  const timber = '#805233',
    trim = '#d4a060',
    face = '#65311d'
  const depth = (i: number) => (i === 0 ? 5.91 : i === 8 ? stairStart : 6 + (i - 0.5) * 1.2)
  function corner(t: number, h: number, d: number): XYZ {
    const x = t * (15.21 - 0.834 * (d - 6))
    return [x, h, d + 1.026 * (Math.max(0, Math.abs(x) - 5) / 10.3) ** 2]
  }
  const nosing = (t: number, h: number, d: number): XYZ => {
    const [x, , z] = corner(t, h, d)
    return [x, h, z + 0.022]
  }
  for (let i = 0; i <= 7; i++) {
    const back = depth(i),
      front = depth(i + 1)
    const y = walkHeight(6 + i * 1.2),
      lower = i === 7 ? stallsLevel : walkHeight(6 + (i + 1) * 1.2)
    const slices = 24
    for (let j = 0; j < slices; j++) {
      const l = (j * 2) / slices - 1,
        r = ((j + 1) * 2) / slices - 1
      for (let plank = 0; plank < 6; plank++) {
        const d = back + ((front - back) * plank) / 6,
          e = back + ((front - back) * (plank + 1)) / 6
        b.board(
          (plank + i) % 3 ? timber : '#895935',
          corner(l, y, d),
          corner(l, y, e),
          corner(r, y, e),
          corner(r, y, d),
        )
      }
      b.board(
        face,
        corner(l, lower, front),
        corner(r, lower, front),
        corner(r, y, front),
        corner(l, y, front),
      )
      b.board(
        trim,
        nosing(l, y - 0.035, front),
        nosing(r, y - 0.035, front),
        nosing(r, y, front),
        nosing(l, y, front),
      )
      b.board(
        '#351b16',
        nosing(l, lower, front),
        nosing(r, lower, front),
        nosing(r, lower + 0.03, front),
        nosing(l, lower + 0.03, front),
      )
      if (i === 7 && (j === 4 || j === 8 || j === 15 || j === 19)) {
        const [x, , z] = nosing((l + r) / 2, y, front)
        b.bar(ebony, x, y - 0.174, z, 0.489, 0.15, 0.116)
        b.bar('#ffbe78', x, y - 0.201, z + 0.059, 0.401, 0.057, 0.045, 4)
      }
    }
    for (const s of [-1, 1]) {
      const a = s > 0 ? back : front,
        c = s > 0 ? front : back
      b.board(face, corner(s, stallsLevel, a), corner(s, y, a), corner(s, y, c), corner(s, stallsLevel, c))
      // Sloping handrails and the crimson return at each end of a tread.
      const [x, , z] = corner(s, y, back),
        [u, , v] = corner(s, y, front)
      const h = walkHeight(back) + 0.95,
        k = walkHeight(front) + 0.95
      b.beam(brass, [x, y, z], [x, h, z], 0.047)
      b.beam(gold, [x, h, z], [u, k, v], 0.056)
      b.beam(brass, [x, h - 0.419, z], [u, k - 0.419, v], 0.028)
      b.beam('#732319', [x, y + 0.071, z], [u, y + 0.071, v], 0.179, 1)
      if (i === 7) b.beam(brass, [u, y, v], [u, k, v], 0.047)
    }
  }
  // Inset pale panelling on the back of the console dais between the two
  // entry slots. Leave space for the bench and organist behind it.
  b.bar('#391711', 0, 0.622, 5.246, 1.395, 1.031, 0.121, 1)
  b.bar('#f4d7a3', 0, 0.565, 5.308, 1.302, 0.721, 0.079)
  b.bar(ebony, 0, 0.707, 5.362, 1.282, 0.129, 0.027)
  for (let j = -2; j <= 2; j++) {
    b.detail('quatrefoil', brass, [j * 0.233, 0.435, 5.356], [0.184, 0.202, 0.047])
    b.bar(gold, j * 0.233, 0.707, 5.381, 0.127, 0.029, 0.018, 3)
  }
  for (const y of [0.17, 0.958, 1.139]) b.bar(gold, 0, y, 5.296, 1.416, 0.029, 0.146, 3)
  b.bar('#4f1318', 0, 1.093, 5.253, 1.437, 0.085, 0.199, 5)
  // Rising choir stalls with aisle lights and brass rails.
  for (const side of [-1, 1]) {
    // The red flank walls tie the fixed stalls to the edge of the apron.
    for (let k = 0; k < 7; k++) {
      const x = side * (15.188 - k * 0.409),
        z = 8.31 + k * 1.328
      const h = 0.256 - 0.157 * k
      b.frame([x, 0, z], -side * 1.272, () => {
        b.bar('#771625', 0, (stallsLevel + h) / 2, 0, 1.415, h - stallsLevel, 0.196, 5)
        b.bar('#941f2e', 0, h, 0, 1.416, 0.169, 0.267, 5)
        b.bar(gold, 0, h - 0.114, 0.095, 1.401, 0.035, 0.088, 3)
      })
    }
    // A splayed guard below the choir, returning into the handrails.
    for (let j = 0; j < 8; j++) {
      const x = side * (5.435 + j * 1.272),
        z = 5.379 + j * 0.311
      b.frame([x, 0, z], -side * 0.24, () => {
        b.bar('#471914', 0, 0.441, 0, 1.323, 0.726, 0.111, 1)
        b.bar('#751a25', 0, 0.681, 0.056, 1.309, 0.414, 0.026, 5)
        b.bar(gold, 0, 1.021, 0.029, 1.329, 0.043, 0.083, 3)
        b.bar(brass, 0, 0.535, 0.031, 1.329, 0.027, 0.091, 3)
        b.bar(gold, side * 0.655, 0.591, 0.079, 0.044, 0.895, 0.046, 3)
      })
    }
    // Inner landing behind the short velvet guard. Fascias continue
    // behind the choir stairs to hide their open backs from the stalls.
    b.bar('#5d2515', side * 6.238, 0.287, 3.764, 3.99, 0.577, 3.01, 1)
    b.bar('#662815', side * 6.786, 0.782, 2.263, 4.48, 1.56, 0.362, 1)
    for (let j = 0; j < 6; j++) {
      const x = side * (5.045 + 0.614 * j)
      b.bar('#8d492a', x, 0.997, 2.448, 0.579, 0.987, 0.063, 1)
      b.bar(gold, x, 1.57, 2.423, 0.641, 0.039, 0.239, 3)
    }
    // Velvet front to the choir platform, with brass posts and a return
    // at the opening for the console.
    for (let bay = 0; bay < 4; bay++) {
      const x = side * (1.87 + 0.84 * bay)
      for (let j = -4; j <= 4; j++) {
        b.add('round', j % 2 ? '#470f1a' : '#641326', [x + j * 0.093, 0.529, 5.13], [0.14, 0.746, 0.165], 5)
      }
      b.bar(oak, x, 0.19, 5.1, 0.855, 0.27, 0.246, 1)
      for (const y of [0.54, 1.01]) b.bar(gold, x, y, 5.17, 0.853, 0.032, 0.053, 3)
      b.add('round', gold, [x - 0.404 * side, 0.637, 5.192], [0.037, 0.791, 0.037], 3)
      b.add('bead', pale, [x - 0.404 * side, 1.049, 5.192], [0.072, 0.079, 0.072], 3)
    }
    for (let j = 0; j < 8; j++) {
      const h = j * 0.642 + 0.906,
        z = 6.796 - j * 0.69,
        x = 6.39 + j * 0.501
      const radius = 27.09 - (j < 5 ? 1.37 : 0)
      const edge = (hall.width / 58) * Math.sqrt(radius ** 2 - (((hallCentre - z) * 58) / hall.length) ** 2)
      const w = Math.min(17.326, edge) - x
      b.bar('#421717', side * (x + w / 2), (h + stallsLevel) / 2, z, w, h - stallsLevel, 0.718, 1)
      b.bar('#7e1b28', side * (x + w / 2), h - 0.03, z, w, 0.065, 0.709, 5)
      if (j === 7) {
        b.bar('#5d251f', side * (x + w / 2), h + 0.539, z - 0.363, w, 1.081, 0.138, 1)
        b.bar(gold, side * (x + w / 2), h + 1.116, z - 0.363, w, 0.037, 0.151, 3)
      }
      b.bar(gold, side * (x + w / 2), h, z + 0.362, w, 0.035, 0.05, 3)
      b.bar('#8b111e', side * (x - 0.49), h / 2, z, 0.92, h + 0.01, 0.71)
      b.bar(pale, side * (x - 0.47), h - 0.077, z + 0.37, 0.67, 0.035, 0.066, 4)
      b.bar(ebony, side * (x - 0.99), h / 2 + 0.22, z, 0.13, h + 0.6, 0.717)
      b.bar('#682b22', side * (x - 1.06), h / 2 + 0.07, z, 0.067, h + 0.18, 0.697, 1)
      b.add('round', gold, [side * (x - 0.97), h + 0.58, z], [0.061, 1.26, 0.061], 3)
      b.beam(gold, [side * (x - 0.97), h + 1.21, z], [side * (x - 0.469), h + 1.852, z - 0.69], 0.09)
      for (let i = 0; i < Math.floor(w / 0.711); i++) {
        b.frame([side * (x + 0.36 + i * 0.71), h, z], Math.PI, () => seat(0, 0, 0))
      }
    }
    for (let j = 0; j < 4; j++) {
      b.bar(oak, side * 3.76, 0.46 - j * 0.106, 3.1 + j * 0.47, 3.17, 0.91 - j * 0.21, 0.47, 1)
      b.bar(gold, side * 3.76, 0.917 - j * 0.21, 3.31 + j * 0.47, 3.2, 0.022, 0.044, 3)
    }
  }
  const stage = b.finish()
  b = new HallBuilder()
  const count = sectors
  for (let i = 2; i <= count - 2; i++) {
    const a = (2 * Math.PI * i) / count
    const w = 4.62
    b.frame([29 * Math.sin(a), 0, 25 - 29 * Math.cos(a)], -a, () => {
      b.bar('#533021', 0, 10, -0.54, w + 0.14, 24, 0.83, 1)
      if (i <= 3 || i >= count - 3) {
        panels(b, w)
      } else {
        const near = i === 4 || i === count - 4
        for (let j = near ? 1 : 0; j < 3; j++) gallery(firstBox + j * rise, i)
        if (near) {
          b.bar(plaster, 0, 4.39, 0.222, w, 3.68, 0.601)
          for (let k = -1; k <= 1; k++) {
            b.bar('#96532c', k * 1.35, 4.74, 0.548, 1.22, 2.283, 0.132, 1)
            b.bar('#7a1922', k * 1.35, 4.74, 0.605, 1.087, 2.09, 0.147, 5)
          }
          cornice(firstBox + rise, 0.659)
        }
        bank(i, true)
        if (i >= 6 && i <= count - 6) bank(i, false)
      }
      b.bar(oak, 0, 14.96, 0.53, w, 0.65, 1.75, 1)
      b.bar(gold, 0, 15.21, 1.5, w, 0.11, 0.2, 3)
      for (const h of [15.1, 16.5, 20.15, 20.93]) {
        b.bar(plaster, 0, h, 0.4, w, 0.09, 0.59)
        for (let j = -7; j <= 7; j++) b.bar(gold, (j * w) / 15, h - 0.087, 0.61, 0.142, 0.14, 0.21, 3)
      }
      for (const side of [-1, 1])
        for (let k = 0; k < 5; k++) {
          b.bar(brass, side * (2.08 + 0.05 * k), 17.63, 0.283, 0.041, 5.24, 0.108, 3)
        }
      b.bar('#110c0e', 0, 17.64, 0.032, w, 5, 0.204)
      // Deep arcade reveals and layered imposts above the amphitheatre.
      for (const side of [-1, 1]) {
        b.bar(plaster, side * 2.116, 17.652, 0.349, 0.354, 4.875, 0.428)
        b.bar(brass, side * 1.864, 17.039, 0.672, 0.067, 1.839, 0.158, 3)
        b.bar('#b97d41', side * 1.718, 17.039, 0.694, 0.063, 1.839, 0.116, 3)
        for (const h of [17.748, 17.937, 18.111])
          b.bar(creamStripe, side * 2.046, h, 0.73, 0.461, 0.043, 0.311)
        b.detail('quatrefoil', brass, [side * 1.857, 19.602, 0.591], [0.51, 0.478, 0.152])
      }
      b.bar(creamStripe, 0, 19.869, 0.835, 0.189, 0.502, 0.218)
      for (let k = 0; k < 4; k++)
        b.bar(brass, 0, 18.388 + k * 0.273, 0.207, 3.096 - k * 0.321, 0.065, 0.125, 3)
      b.add('curve', plaster, [0, 17.92, 0.53], [2.02, 2.02, 1.92])
      b.add('arch', gold, [0, 17.92, 0.78], [1.86, 1.86, 1.2], 3)
      b.add('arch', brass, [0, 17.92, 0.89], [1.7, 1.7, 1.1], 3)
      b.bar(brass, 0, 19.09, 0.98, 0.048, 1.48, 0.06, 3)
      b.bar(gold, 0, 18.09, 0.98, 1.02, 0.08, 0.1, 3)
      b.add('bead', '#ffc570', [0, 18.32, 0.98], [0.18, 0.204, 0.18], 4)
      b.add('taper', brass, [0, 18.503, 0.98], [0.29, 0.186, 0.29], 3, [Math.PI, 0, 0])
      for (let j = -5; j <= 5; j++) {
        b.bar(gold, j * 0.351, 15.83, 0.83, 0.049, 0.76, 0.067, 3)
        b.add('bead', brass, [j * 0.351, 15.85, 0.83], [0.12, 0.26, 0.12], 3)
      }
      b.bar(gold, 0, 16.24, 0.84, 4.19, 0.068, 0.1, 3)
      for (const side of [-1, 1]) {
        b.add('round', plaster, [2.11 * side, 16.55, 0.54], [0.32, 3.01, 0.36])
        b.bar(gold, side * 2.09, 17.99, 0.53, 0.54, 0.14, 0.71, 3)
        b.bar(gold, side * 2.09, 15.41, 0.53, 0.54, 0.21, 0.71, 3)
        b.add('bead', '#ffd588', [0.2 * side, 18.16, 0.92], [0.135, 0.148, 0.148], 4)
      }
      b.bar(brass, 0, 20.36, 0.24, w, 0.56, 0.93, 3)
      b.bar(gold, 0, 20.84, 0.24, w, 0.13, 1.27, 3)
      // Radial arched trusses spring from the cornice below the dome.
      for (let j = 0; j < 8; j++) {
        const y = (k: number) => 20.66 + 7.25 * Math.sin(k * 0.185)
        const z = (k: number) => k * 3.52
        b.beam(brass, [0, y(j), z(j)], [0, y(j + 1), z(j + 1)], 0.266)
        b.beam('#241712', [0, y(j) - 0.63, z(j)], [0, y(j + 1) - 0.63, z(j + 1)], 0.123)
        b.beam('#503521', [0, y(j) - 0.63, z(j)], [0, y(j + 1), z(j + 1)], 0.089)
        b.bar('#422a1c', 0, y(j) - 0.325, z(j), 0.11, 0.67, 0.11)
        const halfWidth = (Math.PI * (29 - z(j))) / count
        b.bar('#563523', 0, y(j) - 0.28, z(j), halfWidth * 2.08, 0.176, 0.21, 1)
      }
    })
  }
  canopy(b)
  const shell = b.finish()
  shell.scale.set(hall.width / 58, caseScale.y, hall.length / 58)
  shell.position.z = hallCentre - 25 * shell.scale.z
  stage.add(shell)
  b = new HallBuilder()
  const stride = (stairEnd - stairStart) / stairCount
  for (let i = 0; i < stairCount; i++) {
    // Centre the risers on the smooth camera descent. The first and
    // last half-tread meet the fixed heights of apron and arena.
    const edge = stairStart + (i + 0.5) * stride
    const depth = i ? stride : stride / 2
    const h = walkHeight(stairStart + i * stride) - stallsLevel
    b.bar('#724724', 0, stallsLevel + h / 2, edge - depth / 2, 2.64, h, depth, 1)
    b.bar('#bd9a6b', 0, stallsLevel + h, edge - 0.032, 2.64, 0.012, 0.028, 3)
  }
  for (const side of [-1, 1]) {
    for (let j = 0; j <= 2; j++) {
      const z = stairStart + (j * (stairEnd - stairStart)) / 2
      b.add('round', brass, [side * 1.28, walkHeight(z) + 0.45, z], [0.04, 0.9, 0.04], 3)
    }
    b.beam(
      gold,
      [side * 1.28, walkHeight(stairStart) + 0.9, stairStart],
      [side * 1.28, stallsLevel + 0.9, stairEnd],
      0.061,
    )
    b.bar('#901026', side * aisle, stallsLevel - 0.024, 30.6, 1.56, 0.065, 26, 5)
  }
  // The floor blocks flank two straight aisles. The end chairs are
  // successively omitted on the short wings to follow the arena curve.
  b.bar('#95162b', 0, stallsLevel - 0.021, 18.24, 18.57, 0.063, 1.17, 5)
  const middlePitch = (aisle - 0.898) / 7
  for (let row = 0; row < 24; row++) {
    const z = 22.851 + row * 0.846
    for (let j = 0; j < 14; j++) seat((j - 6.5) * middlePitch, stallsLevel, z, middlePitch, true)
    if (row >= 20) continue
    const length = Math.floor(3.48 + 5.84 * Math.sin((Math.PI * row) / 19))
    for (const side of [-1, 1]) {
      for (let j = 0; j < length; j++) seat(side * (aisle + 1.132 + 0.618 * j), stallsLevel, z, 0.618, true)
    }
  }
  // Portable orchestral chairs and slanted music trays around the empty
  // conductor's podium, clear of the centre steps and cross-aisle.
  const h = walkHeight(stairStart)
  function musicTray(y: number, width: number) {
    b.bar(ebony, 0, y + 0.494, 0, 0.028, 0.975, 0.026)
    b.bar('#392824', 0, y + 0.038, 0, 0.342, 0.044, 0.21)
    b.add('box', '#231916', [0, y + 0.998, 0], [width, 0.379, 0.027], 0, [-0.39, 0, 0])
    b.bar('#413530', 0, y + 0.832, 0.111, width, 0.024, 0.106)
    b.bar(gold, 0, y + 0.841, 0.165, width, 0.008, 0.013, 3)
  }
  for (const side of [-1, 1]) {
    for (let j = 0; j < 6; j++) {
      const x = side * (1.982 + 0.826 * j),
        z = 15.002 + j * j * 0.011
      b.frame([x, h, z], Math.PI - side * (0.212 + 0.103 * j), () => seat(0, 0, 0, 0.69, true))
      if (j % 2 === 1)
        b.frame([x - side * 0.568, h, z + 0.481], Math.PI - side * 0.784, () => musicTray(0, 0.556))
    }
  }
  b.bar('#64361b', 0, stallsLevel + 0.126, 19.833, 1.54, 0.248, 1.354, 1)
  b.bar('#bc7842', 0, stallsLevel + 0.259, 19.833, 1.594, 0.045, 1.41, 1)
  b.bar('#8e1521', 0, stallsLevel + 0.285, 19.833, 1.463, 0.014, 1.297, 5)
  for (const side of [-1, 1]) {
    b.bar(brass, side * 0.721, stallsLevel + 0.693, 20.462, 0.031, 0.864, 0.032, 3)
    b.bar(brass, side * 0.721, stallsLevel + 1.12, 20.138, 0.039, 0.044, 0.683, 3)
  }
  b.bar(gold, 0, stallsLevel + 1.12, 20.462, 1.474, 0.044, 0.035, 3)
  b.frame([0, stallsLevel + 0.289, 19.365], 0, () => musicTray(0, 0.846))
  stage.add(b.finish())
  return stage
}

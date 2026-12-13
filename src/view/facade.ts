import { Builder, gold, pale, oak, brass, ebony, label } from './builder.ts'
import { caseScale, organ } from './scale.ts'
import { prospectSurfaces } from './prospect.ts'

export function frontage() {
  const b = new Builder()
  const surfaces = prospectSurfaces(b)
  const cream = '#cfab73',
    dark = '#6d4327',
    lightOak = '#bd965e'
  b.bar('#120b0a', 0, 9, 1.26 - organ.depth / 2, 19, 18, organ.depth - 4.18)
  b.bar('#120b0a', 0, 9, -0.74, 19, 18, 0.22)
  for (const side of [-1, 1]) b.bar(oak, side * 9.31, 8.7, -4.84, 0.31, 17.4, 9, 1)
  function rosette(x: number, y: number, z: number, r: number) {
    b.add('ring', gold, [x, y, z], [r, r, r], 3)
    for (let j = 0; j < 6; j++) {
      const a = (j * Math.PI) / 3
      b.add(
        'bead',
        pale,
        [x + 0.58 * r * Math.cos(a), y + 0.58 * r * Math.sin(a), z],
        [r * 0.76, r * 0.31, r * 0.42],
        3,
        [0, 0, a],
      )
    }
    b.add('bead', brass, [x, y, z], [r * 0.59, r * 0.59, r * 0.55], 3)
  }
  function trim(x: number, y: number, z: number, w: number) {
    b.bar(dark, x, y, z, w, 0.32, 0.33, 1)
    b.bar(cream, x, y + 0.15, z + 0.04, w + 0.1, 0.084, 0.42)
    b.bar(gold, x, y - 0.12, z + 0.07, w, 0.06, 0.38, 3)
    b.bar(brass, x, y - 0.25, z, w - 0.18, 0.07, 0.28, 3)
    for (let i = 0.12; i < w - 0.1; i += 0.2) b.bar(gold, x - w / 2 + i, y, z + 0.19, 0.097, 0.13, 0.072, 3)
  }
  function column(x: number, y: number, z: number, h: number, w: number) {
    b.bar(dark, x, y + h / 2, z, w, h, w * 0.79, 1)
    b.bar(cream, x, y + h / 2, z + w * 0.34, w * 0.8, h, w * 0.17)
    for (let i = -2; i <= 2; i++)
      b.add(
        'round',
        i % 2 === 0 ? gold : brass,
        [x + i * w * 0.164, y + h / 2, z + w * 0.43],
        [w * 0.123, h, w * 0.13],
        3,
      )
    for (const f of [0, h]) {
      b.bar(cream, x, y + f, z, w * 1.42, 0.24, w * 1.31)
      b.bar(gold, x, y + f + 0.14, z, w * 1.55, 0.068, w * 1.42, 3)
      b.bar(gold, x, y + f - 0.14, z, w * 1.33, 0.054, w * 1.22, 3)
    }
    b.add('bead', gold, [x, y + h - 0.14, z + w * 0.55], [w, 0.66, 0.25], 3)
  }
  function pipe(x: number, base: number, z: number, h: number, d: number, colour: string, semitones = 0) {
    // The large towers have long tapered feet under their speaking length.
    const foot = d > 0.5 ? h - (10.49 * 2 ** (-semitones / 12)) / caseScale.y : Math.min(1.83, h * 0.21)
    const lip = base + foot
    const cone = foot - 0.26 * d
    const resonator = h - foot - 0.92 * d
    b.add('taper', colour, [x, base + cone * 0.5, z], [0.96 * d, cone, 0.96 * d], 2)
    surfaces.mouth(x, lip, z, d)
    b.add('tube', colour, [x, base + h - resonator * 0.5, z], [d, resonator, d], 2)
    b.add('throat', '#312826', [x, base + h - 0.32 * d, z], [d, 0.64 * d, d])
    b.add('round', ebony, [x, base + h - 0.64 * d, z], [d * 0.96, 0.009, d * 0.96])
    b.add('ring', colour, [x, base + h, z], [d * 0.476, d * 0.476, d * 0.195], 2, [Math.PI / 2, 0, 0])
    b.bar('#120e12', x, lip + 0.095 * d, z + d * 0.23, d * 0.78, d * 0.47, d * 0.032)
    b.add('round', brass, [x, base + 0.025, z], [d * 0.31, 0.055, d * 0.31], 3)
    b.bar(gold, x, lip - 0.015 * d, z + 0.382 * d, 0.673 * d, 0.047 * d, 0.07 * d, 3)
    b.bar(pale, x, lip + 0.19 * d, z + 0.378 * d, 0.65 * d, 0.014 * d, 0.025 * d, 3)
    for (const s of [-1, 1]) {
      b.bar(colour, x + s * 0.321 * d, lip + 0.101 * d, z + 0.402 * d, 0.031 * d, 0.34 * d, 0.175 * d, 2)
      b.beam(
        gold,
        [x + s * 0.321 * d, lip + 0.273 * d, z + 0.386 * d],
        [x, lip + 0.82 * d, z + 0.5 * d],
        0.024 * d,
      )
    }
    b.add('round', gold, [x, lip - 0.274 * d, z], [0.985 * d, 0.052 * d, 0.985 * d], 3)
    if (d > 0.5)
      for (const y of [lip + 0.94 * d, base + h - 0.29]) {
        b.add('round', brass, [x, y, z], [1.023 * d, 0.092, 1.023 * d], 3)
        for (const s of [-1, 1]) b.add('round', gold, [x, y + s * 0.046, z], [1.039 * d, 0.021, 1.039 * d], 3)
      }
  }
  // Pierced ironwork between the oak pilasters. Keep the shadow behind the
  // grille separate from the face so that the tracery has depth at the desk.
  function grille(x: number, y: number, z: number, w: number, h: number, nx: number, ny: number) {
    const dx = w / nx,
      dy = h / ny
    b.bar('#0d0b10', x, y, z - 0.114, w, h, 0.1)
    for (const s of [-1, 1]) {
      b.bar(dark, x + s * (w / 2 + 0.052), y, z, 0.101, h + 0.23, 0.234, 1)
      b.bar(gold, x + s * (w / 2 + 0.021), y, z + 0.126, 0.038, h + 0.12, 0.043, 3)
      b.bar(cream, x, y + s * (h / 2 + 0.052), z, w + 0.112, 0.1, 0.237, 1)
      b.bar(gold, x, y + s * (h / 2 + 0.012), z + 0.117, w + 0.11, 0.036, 0.051, 3)
    }
    for (let j = 0; j <= nx; j++) b.bar('#443935', x - w / 2 + dx * j, y, z, 0.022, h, 0.046)
    for (let k = 0; k < ny; k++) {
      const row = y - h / 2 + dy * (k + 0.5)
      for (let j = 0; j < nx; j++) {
        const col = x - w / 2 + dx * (j + 0.5)
        for (const s of [-1, 1])
          for (const end of [-1, 1])
            b.add(
              'box',
              '#4b4039',
              [col + s * dx * 0.245, row + end * dy * 0.245, z + 0.016],
              [0.019, Math.hypot(dx, dy) * 0.54, 0.038],
              0,
              [0, 0, end * s * Math.atan2(dx, dy)],
            )
        if ((k + j) % 2 === 0) b.add('bead', '#887156', [col, row, z + 0.027], [dx * 0.22, dy * 0.28, 0.041])
      }
    }
  }
  // Raised and fielded panels: the shadow lines on the raised centre
  // and the mitred outer frame remain visible when the case is floodlit.
  function raisedPanel(x: number, y: number, z: number, w: number, h: number) {
    b.bar('#704521', x, y, z, w, h, 0.045, 1)
    b.bar('#b58a55', x, y, z + 0.026, w - 0.096, h - 0.127, 0.044, 1)
    b.bar('#caab7a', x, y, z + 0.065, w - 0.225, h - 0.231, 0.042, 1)
    for (const sign of [-1, 1]) {
      b.add(
        'box',
        sign > 0 ? '#86603b' : '#ad834f',
        [x + sign * (w / 2 - 0.082), y, z + 0.062],
        [0.099, h - 0.12, 0.025],
        1,
        [0, sign * 0.5, 0],
      )
      b.add(
        'box',
        sign > 0 ? '#e7c687' : '#855c35',
        [x, y + sign * (h / 2 - 0.082), z + 0.062],
        [w - 0.216, 0.104, 0.023],
        1,
        [-sign * 0.47, 0, 0],
      )
      b.bar('#efcf94', x + sign * (w / 2 - 0.016), y, z + 0.059, 0.029, h - 0.027, 0.021)
      b.bar('#efcf94', x, y + sign * (h / 2 - 0.016), z + 0.059, w, 0.029, 0.021)
    }
  }
  b.bar(lightOak, 0, 2.05, 0.35, 18.82, 4.1, 1.6, 1)
  b.bar('#271811', 0, 1.91, 1.55, 4.54, 3.82, 0.84, 1)
  b.bar('#100e10', 0, 2.18, 2.08, 1.69, 1.41, 0.17)
  b.bar('#5c341e', 0, 0.87, 2.27, 2.19, 1.74, 0.58, 1)
  grille(0, 3.253, 2.29, 2.16, 0.79, 14, 4)
  trim(0, 2.65, 2.47, 2.47)
  b.bar('#b98e59', 0, 1.72, 2.82, 2.33, 0.115, 1.15, 1)
  b.bar('#ffcd78', 0, 1.636, 3.264, 1.85, 0.033, 0.063, 4)
  for (const side of [-1, 1]) {
    b.bar(dark, side * 1.019, 1.287, 2.38, 0.38, 2.51, 0.78, 1)
    column(side * 1.012, 0.13, 2.729, 2.419, 0.264)
    b.bar(lightOak, side * 1.012, 0.89, 2.803, 0.316, 1.63, 0.13, 1)
    for (const s of [-1, 1]) b.bar(gold, side * 1.012 + s * 0.132, 0.89, 2.875, 0.021, 1.54, 0.023, 3)
    grille(side * 1.712, 1.997, 2.113, 0.652, 3.336, 4, 16)
    // Broad pale panels with the inset, continuous upper ventilation band.
    const bay = side * 5.75
    b.bar('#be9d6b', bay, 1.352, 1.212, 3.42, 2.5, 0.164, 1)
    grille(bay, 2.957, 1.358, 3.106, 0.629, 19, 3)
    for (const s of [-1, 1]) {
      raisedPanel(bay + s * 0.729, 1.33, 1.304, 1.409, 1.944)
      for (const height of [0.525, 2.112]) {
        b.bar('#735033', bay + s * 1.447, height, 1.407, 0.093, 0.118, 0.028)
        b.add('round', brass, [bay + s * 1.461, height, 1.434], [0.031, 0.166, 0.031], 3)
      }
      b.bar(cream, bay + s * 1.566, 1.373, 1.352, 0.117, 2.43, 0.147, 1)
      b.bar(gold, bay + s * 1.51, 1.373, 1.427, 0.029, 2.41, 0.044, 3)
      b.bar(cream, bay, 1.33 + s * 1.113, 1.356, 3.15, 0.123, 0.169, 1)
      b.bar(gold, bay, 1.33 + s * 1.042, 1.416, 3.12, 0.028, 0.049, 3)
    }
    // Recessed keyhole and brass escutcheon on the access door.
    b.add('bead', brass, [bay - 0.142 * side, 1.754, 1.416], [0.088, 0.131, 0.044], 3)
    b.bar(ebony, bay - 0.142 * side, 1.75, 1.441, 0.016, 0.045, 0.013)
    for (const [y, depth, height, tint] of [
      [2.484, 0.183, 0.061, '#59341f'],
      [2.539, 0.289, 0.055, '#bb9966'],
      [2.578, 0.358, 0.026, '#ffda94'],
      [3.339, 0.286, 0.053, '#936336'],
      [3.385, 0.348, 0.034, '#efcd8d'],
    ] as const)
      b.bar(tint, bay, y, 1.396, 3.424, height, depth, 1)
    b.bar(cream, bay, 3.638, 1.27, 3.44, 0.485, 0.324, 1)
    b.bar(dark, bay, 3.43, 1.433, 3.47, 0.063, 0.146, 1)
  }
  trim(0, 4.13, 1.4, 18.51)
  for (let j = -23; j <= 23; j++) {
    const x = 0.393 * j,
      z = Math.abs(j) < 6 ? 2.257 : 1.555
    b.bar(lightOak, x, 3.883, z - 0.212, 0.398, 0.371, 0.481, 1)
    b.bar('#6c492b', x, 3.885, z + 0.045, 0.232, 0.203, 0.044, 1)
    rosette(x, 3.89, z + 0.082, 0.091)
  }
  for (const c of [-5.75, 0, 5.75]) {
    const w = c === 0 ? 3.96 : 3.35,
      z = c === 0 ? 1.22 : 0.84
    b.bar(ebony, c, 9.3, -0.136, w, 10, 0.44)
    // Two unpolished ranks recede into the shadow below the pelmet.
    // Staggered centres give parallax between the visible pipe tops.
    for (let row = 0; row < 2; row++) {
      const n = row ? 13 : 18
      const depth = row ? 0.211 : z - 0.367
      const step = w / n
      const base = row ? 10.55 : 10.22
      b.bar('#2b1e1a', c, base - 0.077, depth, w, 0.155, 0.232, 1)
      for (let i = 0; i < n; i++) {
        const dx = i - 0.5 * (n - 1)
        const x = c + step * dx
        const top = row
          ? 15.969 + 0.143 * Math.cos(i * 0.97)
          : 14.469 + 1.54 * ((2 * Math.abs(dx)) / n) ** 1.6 + 0.071 * Math.sin(i * 1.03)
        const d = step * (row ? 0.777 : 0.802) + 0.007 * Math.cos(3 * i)
        const tint = row ? '#27232a' : i % 3 === 0 ? '#4b4140' : '#433b3a'
        b.add('tube', tint, [x, (base + top) / 2, depth], [d, top - base, d])
        b.add('round', '#140f10', [x, top - 0.056, depth], [d * 0.968, 0.014, d * 0.968])
        b.add('tube', row ? '#322c2a' : '#6a5a4c', [x, top - 0.016, depth], [d * 1.035, 0.021, d * 1.035])
        if (!row)
          b.bar(
            '#73655c',
            x - 0.24 * d,
            (base + top) / 2,
            depth + 0.436 * d,
            d * 0.047,
            top - base - 0.033,
            0.005,
          )
      }
    }
    for (const s of [-1, 1])
      b.bar('#462f20', c + s * (w * 0.5 - 0.058), 13.351, 0.147, 0.091, 5.932, 0.096, 1)
    // A field of smaller diapasons rising on either side of each round arch.
    for (let j = -9; j <= 9; j++) {
      const x = (j * w) / 19
      const base = 6.91 + Math.sqrt(Math.max(0, (w * 0.5) ** 2 - x * x))
      const top = 13.37 + 2.11 * (Math.abs(j) / 9) ** 1.31
      b.bar(dark, c + x, base - 0.235, z + 0.225, w / 19 + 0.008, 0.47, 0.9, 1)
      b.add('round', brass, [c + x, base + 0.031, z], [w / 32, 0.066, w / 32], 3)
      b.bar(gold, c + x, base - 0.075, z + 0.686, w / 19 + 0.004, 0.042, 0.048, 3)
      pipe(c + x, base, z, top - base, (w / 19) * 0.94, '#dcdadc')
    }
    // The three arched openings are deep sound outlets. Behind the dark
    // screen a recessed rank is barely visible in the spill from the arch.
    const inner = w / 2 - 0.377
    b.bar('#0d0b10', c, 6.392, 0.223, w - 0.189, 4.023, 0.064)
    for (let j = -12; j <= 12; j++) {
      const x = (j * inner) / 12.6
      const h = 2.132 + Math.sqrt(inner ** 2 - x ** 2)
      const d = 0.061 + 0.013 * Math.cos(j * 0.6)
      b.add('round', '#312a27', [c + x, 4.41 + h / 2, 0.393], [d, h, d])
      b.bar('#161215', c + x, 4.41 + h / 2, z + 0.028, 0.025, h, 0.05)
    }
    for (const s of [-1, 1]) {
      b.bar('#241a18', c + s * (inner + 0.074), 5.476, (z + 1.041) / 2, 0.181, 2.17, z + 0.532, 1)
      b.bar(brass, c + s * (inner + 0.025), 5.476, z + 0.659, 0.062, 2.25, 0.112, 3)
    }
    for (let j = 0; j < 37; j++) {
      const a = ((j + 0.5) * Math.PI) / 37,
        radius = inner + 0.112
      b.add(
        'box',
        j % 2 ? '#4a3021' : '#382317',
        [c + radius * Math.cos(a), 6.56 + radius * Math.sin(a), (z + 0.98) / 2],
        [0.226, ((radius + 0.12) * Math.PI) / 37, z + 0.422],
        1,
        [0, 0, a],
      )
    }
    for (let i = 0; i < 3; i++)
      b.add('arch', i === 0 ? gold : brass, [c, 6.56, z + 0.623 - 0.146 * i], [inner, inner, 0.774], 3)
    b.bar('#32221a', c, 4.468, z - 0.062, w - 0.5, 0.11, 1.36, 1)
    b.bar('#443832', c, 5.36, z + 0.078, w - 0.638, 0.032, 0.051)
    for (let j = 0; j < 4; j++) {
      const r = w / 2 - j * 0.116
      b.add(
        j === 0 ? 'curve' : 'arch',
        [dark, gold, cream, pale][j],
        [c, 6.56, z + 0.65 + j * 0.078],
        [r, r, 0.98],
        j % 2 ? 3 : 0,
      )
    }
    for (let j = 0; j < 35; j++) {
      const a = (j * Math.PI) / 34,
        r = w / 2 - 0.175
      if (j % 2 === 1) {
        const edge = w / 2 + 0.014
        b.add(
          'box',
          j % 4 === 1 ? brass : dark,
          [c + Math.cos(a) * edge, 6.56 + Math.sin(a) * edge, z + 0.802],
          [0.176, 0.138, 0.081],
          1,
          [0, 0, a],
        )
        b.add(
          'bead',
          pale,
          [c + Math.cos(a) * edge, 6.56 + Math.sin(a) * edge, z + 0.857],
          [0.104, 0.058, 0.056],
          3,
          [0, 0, a],
        )
      }
      b.add('bead', gold, [c + Math.cos(a) * r, 6.56 + Math.sin(a) * r, z + 0.93], [0.12, 0.12, 0.12], 3)
    }
    for (const side of [-1, 1]) column(c + side * (w / 2 - 0.16), 4.27, z + 0.72, 2.25, 0.32)
    b.bar(cream, c, 6.57 + w / 2, z + 0.82, 0.47, 0.56, 0.22)
    rosette(c, 6.57 + w / 2, z + 0.958, 0.185)
    for (const sign of [-1, 1])
      for (let j = 0; j < 19; j++) {
        b.add(
          'bead',
          pale,
          [c + sign * (w * 0.5 - 0.15), 4.48 + 0.106 * j, z + 0.94],
          [0.079, 0.071, 0.062],
          3,
        )
      }
    trim(c, 4.27, z + 0.78, w + 0.53)
    // Egg-and-dart carving along the projecting shelf above each grille.
    const apron = z + 0.956
    const length = w + 0.42
    b.bar('#3a241a', c, 4.044, apron - 0.036, length, 0.176, 0.174)
    b.bar(gold, c, 3.953, apron + 0.054, length, 0.031, 0.053, 3)
    for (let k = -10; k <= 10; k++) {
      const x = c + (length * k) / 21
      b.add('bead', k % 2 ? '#bd8c4b' : '#d9ab62', [x, 4.043, apron + 0.047], [0.096, 0.146, 0.104], 3)
      for (const s of [-1, 1])
        b.add('box', cream, [x + s * 0.066, 4.057, apron + 0.07], [0.016, 0.132, 0.049], 0, [
          0,
          0,
          -s * 0.144,
        ])
    }
  }
  function tower(x: number, w: number, z: number) {
    const wall = z + 0.283
    // Panelled pier with bead-and-reel moulding and a pendant, faceted
    // corbel under the forward pipe, visible from the console looking up.
    b.bar(lightOak, x, 2.023, (wall + 0.974) / 2, w * 0.827, 3.982, wall - 0.974, 1)
    b.bar('#71502e', x, 1.926, wall + 0.009, w * 0.747, 3.771, 0.082, 1)
    b.bar('#c9a878', x, 1.926, wall + 0.064, w * 0.696, 3.678, 0.072, 1)
    for (const s of [-1, 1]) {
      const upright = x + s * w * 0.362
      b.bar(cream, upright, 1.983, wall + 0.096, 0.117, 3.806, 0.104, 1)
      b.bar(gold, upright, 1.983, wall + 0.15, 0.06, 3.822, 0.033, 3)
      b.bar(brass, x + s * w * 0.221, 1.652, wall + 0.102, 0.042, 3.056, 0.027, 3)
      for (let j = 0; j < 31; j++)
        b.add('bead', pale, [upright, 0.213 + j * 0.114, wall + 0.167], [0.04, 0.057, 0.029], 3)
    }
    const front = wall + 0.167
    b.add('bead', brass, [x, 2.972, front], [0.179, 0.195, 0.184], 3)
    b.add('taper', dark, [x, 3.29, front], [0.579, 0.548, 0.528], 1)
    for (const [height, width, depth, tint] of [
      [3.038, 0.298, 0.066, gold],
      [3.126, 0.482, 0.097, cream],
      [3.218, 0.516, 0.064, brass],
      [3.332, 0.547, 0.035, gold],
      [3.402, 0.592, 0.082, cream],
      [3.467, 0.677, 0.045, gold],
      [3.55, 0.711, 0.096, dark],
      [3.647, 0.812, 0.117, brass],
    ] as const)
      b.add('round', tint, [x, height, front], [width, depth, width], 3)
    // Three planes of the projecting cornice. Each carries its own frieze.
    b.bar(dark, x, 4.068, z + 0.202, w + 0.139, 0.568, 0.681, 1)
    b.bar(cream, x, 4.334, z + 0.132, w + 0.17, 0.091, 1.02, 1)
    for (const k of [-1, 0, 1]) {
      const angle = k * 0.708,
        r = 0.526
      b.frame([x + r * Math.sin(angle), 3.95, front + r * Math.cos(angle)], angle, () => {
        b.bar(dark, 0, 0.076, -0.26, 0.423, 0.571, 0.52, 1)
        b.bar('#8b683e', 0, 0.069, 0.018, 0.405, 0.224, 0.055, 1)
        b.bar('#433021', 0, 0.069, 0.046, 0.184, 0.189, 0.033)
        rosette(0, 0.069, 0.067, 0.086)
        for (const y of [-0.192, -0.122, 0.212, 0.32, 0.374])
          b.bar(y === 0.32 ? cream : gold, 0, y, 0, 0.453, 0.056, 0.159, 3)
        for (let j = -2; j <= 2; j++) {
          b.add('bead', gold, [j * 0.077, -0.263, 0.008], [0.069, 0.139, 0.111], 3, [0.314, 0, 0])
          b.bar(brass, j * 0.079, 0.267, 0.028, 0.052, 0.062, 0.106, 3)
        }
      })
    }
  }
  for (const side of [-1, 1]) {
    for (const [center, width] of [
      [2.97, 1.99],
      [8.25, 1.72],
    ]) {
      const inner = center < 4
      const z = inner ? 1.67 : 1.32
      for (let j = -1; j <= 1; j++)
        pipe(
          side * center + (j * width) / 3,
          4.39,
          z + 0.33 * (1 - Math.abs(j)),
          12.06 - 0.55 * Math.abs(j),
          (width / 3) * 0.97,
          '#e7e4d8',
          (inner ? 0 : 6) + (side === 1 ? 1 : 0) + (j === 0 ? 0 : j === side ? 2 : 4),
        )
      tower(side * center, width, z)
    }
    for (const s of [1.985, 3.995, 7.421, 9.16]) {
      const x = s * side
      b.bar(oak, x, 10.04, 0.679, 0.121, 11.46, 1.064, 1)
      b.bar(gold, x, 10.04, 1.23, 0.052, 11.46, 0.096, 3)
      for (const y of [4.66, 8.24, 11.67, 15.42]) {
        b.add('round', brass, [x, y, 1.243], [0.117, 0.226, 0.119], 3)
        for (const h of [-0.111, 0.111]) b.add('round', pale, [x, y + h, 1.243], [0.152, 0.032, 0.156], 3)
      }
    }
  }
  // Follow the tower projections with the pierced stay. Join successive
  // facets along their chord, so that the rails read continuously from below.
  const railZ = (x: number) =>
    1.43 + 1.04 * Math.exp(-((Math.abs(x) - 3) ** 2)) + 0.74 * Math.exp(-((Math.abs(x) - 8.24) ** 2))
  for (let i = -45; i <= 45; i++) {
    const x = i * 0.201,
      z = railZ(x),
      dz = railZ(x + 0.1) - railZ(x - 0.1)
    const span = Math.hypot(0.2, dz)
    b.frame([x, 11.67, z], -Math.atan2(dz, 0.2), () => {
      for (const sign of [-1, 1]) {
        b.bar(gold, 0, sign * 0.203, 0, span + 0.017, 0.082, 0.11, 3)
        b.bar(brass, 0, sign * 0.265, 0, span + 0.019, 0.052, 0.089, 3)
        b.add('bead', pale, [0, sign * 0.209, 0.061], [0.068, 0.053, 0.041], 3)
      }
      b.add('ring', gold, [0, 0, 0], [span * 0.475, 0.159, 0.313], 3)
      b.add('bead', brass, [0, 0, 0], [0.084, 0.141, 0.075], 3)
    })
  }
  for (const x of [-9.1, -8.25, -5.75, -2.97, 0, 2.97, 5.75, 8.25, 9.1]) {
    const z = railZ(x)
    const face =
      Math.abs(x) === 2.97 ? 2.32 : Math.abs(x) === 8.25 ? 1.927 : Math.abs(x) === 5.75 ? 0.922 : 1.312
    for (const y of [11.467, 11.873]) {
      b.bar(brass, x, y, (z + face) / 2, 0.053, 0.054, z - face + 0.021, 3)
      b.add('bead', gold, [x, y, z + 0.059], [0.093, 0.092, 0.046], 3)
    }
  }
  trim(0, 18.36, 2.34, 19.42)
  b.add('bead', '#4d0b14', [0, 16.89, 2.62], [2.16, 2.02, 0.19])
  for (const r of [0.85, 0.92]) b.add('ring', gold, [0, 16.85, 2.76], [r, r, 0.21], 3)
  // Interlaced gilded initials, a coronet and raised leaf embroidery.
  for (const [index, letter] of ['R', 'A', 'H'].entries()) {
    const glyph = label(
      letter,
      index === 1 ? 0.96 : 0.82,
      index === 1 ? 1.54 : 1.16,
      index === 1 ? '#ffefb7' : '#dba557',
    )
    glyph.position.set((index - 1) * 0.336, 16.78 + (index === 1 ? 0.063 : 0), 2.821 + index * 0.006)
    glyph.rotation.z = (1 - index) * 0.146
    b.group.add(glyph)
  }
  for (let j = 0; j < 52; j++) {
    const a = (j / 52) * 2 * Math.PI
    b.add('bead', pale, [0.886 * Math.cos(a), 16.85 + 0.886 * Math.sin(a), 2.853], [0.053, 0.056, 0.055], 3)
  }
  for (const side of [-1, 1]) {
    for (let j = 0; j < 16; j++) {
      const a = (j / 15) * 2.42 - 0.69
      const x = side * (0.14 + 0.963 * Math.cos(a))
      const y = 16.83 + 0.85 * Math.sin(a)
      b.add('bead', gold, [x, y, 2.819], [0.195, 0.075, 0.097], 3, [0, 0, side * (a + 0.52)])
    }
    b.beam(gold, [0, 17.93, 2.842], [side * 0.373, 18.116, 2.842], 0.054)
    b.add('bead', pale, [side * 0.373, 18.116, 2.842], [0.09, 0.09, 0.072], 3)
  }
  b.bar(gold, 0, 18.115, 2.85, 0.194, 0.049, 0.067, 3)
  b.bar(gold, 0, 18.113, 2.85, 0.051, 0.246, 0.053, 3)
  for (const side of [-1, 1]) {
    for (let j = 0; j < 13; j++)
      b.add('bead', gold, [side * (0.37 + j * 0.054), 16.03 + j * 0.098, 2.79], [0.15, 0.145, 0.06], 3)
    b.beam(gold, [0, 17.52, 2.8], [side * 0.36, 17.87, 2.8], 0.062)
  }
  for (let j = -2; j <= 2; j++) b.add('bead', pale, [j * 0.17, 17.9, 2.78], [0.12, 0.15, 0.1], 3)
  b.group.scale.set(caseScale.x, caseScale.y, 1)
  return surfaces.finish()
}

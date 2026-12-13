import * as T from 'three'
import type { Registration } from '../instrument/action.ts'
import { engraving, jambs } from '../instrument/jambs.ts'
import { Builder, brass, label } from './builder.ts'
import { deskRise, jambOffset } from './scale.ts'

const controls = jambs.flatMap((j) => j.actions)

// Individual engraved legends, inlaid red letters on the couplers.
function legends() {
  const canvas = document.createElement('canvas')
  canvas.width = 2048
  canvas.height = 1408
  const g = canvas.getContext('2d')!
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  controls.forEach((id, i) => {
    const x = (i % 16) * 128 + 64,
      y = Math.floor(i / 16) * 128 + 64
    const lines = engraving(id)
    const s = id.startsWith('stop:')
    g.save()
    g.translate(x, y)
    const patina = g.createRadialGradient(-11, -18, 12, 0, 0, 66)
    patina.addColorStop(0, '#fffef7')
    patina.addColorStop(0.8, '#f4ede0')
    patina.addColorStop(0.93, '#e5daca')
    patina.addColorStop(1, '#baa98d')
    g.fillStyle = patina
    g.fillRect(-64, -64, 128, 128)
    const height = Math.min(23, 86 / lines.length)
    g.font = 'bold ' + height + 'px Arial'
    lines.forEach((line, k) => {
      const v = (k - (lines.length - 1) / 2) * height
      const span = 2 * Math.sqrt(54 * 54 - v * v)
      g.fillStyle = '#fff'
      g.fillText(line, 0, v + 1.6, span)
      g.fillStyle = s ? '#211b1a' : '#861d15'
      g.fillText(line, 0, v, span)
    })
    g.restore()
  })
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const material = new T.MeshStandardMaterial({ map, roughness: 0.31, envMapIntensity: 0.5 })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute float drawn; varying float activeStop;varying vec2 face;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        `
      #include <uv_vertex>
      activeStop=drawn;
      face=uv*2.-1.;
      vMapUv=(uv+vec2(float(gl_InstanceID%16),10.-float(gl_InstanceID/16)))/vec2(16.,11.);
    `,
      )
    shader.fragmentShader =
      'varying float activeStop;varying vec2 face;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      #include <map_fragment>
      float rim=smoothstep(.83,.95,length(face));
      diffuseColor.rgb *= mix(vec3(1.),vec3(1.,.76,.47),activeStop);
      totalEmissiveRadiance += vec3(.78,.29,.03)*activeStop*rim + diffuseColor.rgb*.065;
    `,
      )
  }
  return material
}

export function drawknobs(b: Builder, at: number) {
  const head = new T.LatheGeometry(
    [
      [0.014, -0.044],
      [0.018, -0.042],
      [0.021, -0.035],
      [0.024, -0.028],
      [0.032, -0.023],
      [0.038, -0.019],
      [0.041, -0.014],
      [0.042, -0.006],
      [0.0415, 0.002],
      [0.04, 0.009],
      [0.038, 0.013],
      [0.036, 0.015],
    ].map(([r, h]) => new T.Vector2(r, h)),
    32,
  ).rotateX(Math.PI / 2)
  const heads = new T.InstancedMesh(head, new T.MeshStandardMaterial({ roughness: 0.215 }), controls.length)
  // A shallow convex insert picks up a moving highlight when looking along
  // the jamb. Its UVs stay in the unit square of the engraving atlas.
  const insert = new T.RingGeometry(0, 0.0365, 32, 5)
  const positions = insert.attributes.position
  for (let i = 0; i < positions.count; i++) {
    const u = positions.getX(i) / 0.0365,
      v = positions.getY(i) / 0.0365
    const sag = 1 - u * u - v * v
    positions.setZ(i, 0.0028 * sag)
    insert.attributes.uv.setXY(i, u * 0.5 + 0.5, v * 0.5 + 0.5)
    insert.attributes.normal.setXYZ(i, 0.153 * u, 0.153 * v, 1)
  }
  const faces = new T.InstancedMesh(insert, legends(), controls.length)
  faces.name = 'drawknob-faces'
  const active = new T.InstancedBufferAttribute(new Float32Array(controls.length), 1)
  faces.geometry.setAttribute('drawn', active)
  const stems = new T.InstancedMesh(
    new T.CylinderGeometry(0.014, 0.016, 0.155, 16).rotateX(Math.PI / 2),
    new T.MeshStandardMaterial({ color: '#eee5d3', roughness: 0.26 }),
    controls.length,
  )
  const poses: T.Matrix4[] = []
  const ring = new T.Color('#eee6d6'),
    lit = new T.Color('#e99728')
  jambs.forEach(({ name, actions }, panel) => {
    const side = panel < 4 ? -1 : 1
    const x = ((panel % 4) - 1.5) * 0.234
    // Leave a sightline over the key cheeks to the bottom couplers.
    const top = [0.855, 0.78, 0.717, 0.671, 0.722, 0.757, 0.794, 0.839][panel]
    b.frame([jambOffset * side, deskRise + 1.68, at + 0.04], -0.68 * side, () => {
      b.bar('#0f0e13', x, 0.158, 0.011, 0.193, 1.675, 0.14, 7)
      for (const s of [-1, 1]) {
        b.bar('#262227', x + s * 0.094, 0.158, 0.0815, 0.002, 1.675, 0.002)
        for (const y of [-0.662, 0.975])
          b.add('bead', '#787677', [x + s * 0.079, y, 0.082], [0.01, 0.01, 0.005], 3)
      }
      b.bar('#e4dac4', x, top + 0.082, 0.084, 0.164, 0.036, 0.007)
      const plaque = label(name, 0.148, 0.024, '#161214', 'Arial')
      plaque.applyMatrix4(b.basis.clone().multiply(new T.Matrix4().makeTranslation(x, top + 0.082, 0.088)))
      b.group.add(plaque)
      for (const s of [-1, 1])
        b.add('bead', brass, [x + s * 0.075, top + 0.082, 0.089], [0.005, 0.005, 0.002], 3)
      actions.forEach((_, index) => {
        const px = x + ((index % 2) - 0.5) * 0.087 * (panel % 2 ? 1 : -1)
        const py = top - index * 0.051
        b.add('round', '#342b25', [px, py, 0.085], [0.062, 0.01, 0.062], 0, [Math.PI / 2, 0, 0])
        b.add('round', '#eaddc8', [px, py, 0.1], [0.054, 0.024, 0.054], 0, [Math.PI / 2, 0, 0])
        b.add('round', '#251717', [px, py, 0.115], [0.041, 0.009, 0.041], 0, [Math.PI / 2, 0, 0])
        poses.push(b.basis.clone().multiply(new T.Matrix4().makeTranslation(px, py, 0.187)))
      })
      if (panel === 6) {
        // Paired strips of recessed switches below Great Second.
        for (const y of [-0.563, -0.633]) {
          b.bar('#bcb7b1', x, y + 0.031, 0.083, 0.159, 0.018, 0.003)
          for (let j = -2; j <= 2; j++) {
            const px = x + j * 0.032
            b.bar('#483f3c', px, y, 0.084, 0.018, 0.025, 0.006)
            b.bar('#121215', px, y + 0.003, 0.09, 0.014, 0.021, 0.011)
            b.add('bead', '#c5c2be', [px, y + 0.008, 0.096], [0.005, 0.005, 0.002], 3)
          }
        }
      }
    })
  })
  b.group.add(heads, faces, stems)
  heads.userData.controls = faces.userData.controls = stems.userData.controls = controls
  const matrix = new T.Matrix4(),
    offset = new T.Matrix4()
  const travel = new Float32Array(controls.length).fill(-1)
  const targets = new Float32Array(controls.length)
  let moving = false
  function advance(dt: number) {
    if (!moving) return false
    moving = false
    for (let i = 0; i < controls.length; i++) {
      const goal = targets[i]
      if (travel[i] === goal) continue
      const d = goal - travel[i]
      const amount = travel[i] < 0 || Math.abs(d) < 0.015 ? goal : travel[i] + d * (1 - Math.exp(-dt / 0.043))
      travel[i] = amount
      if (amount !== goal) moving = true
      active.setX(i, amount)
      matrix.copy(poses[i]).multiply(offset.makeTranslation(0, 0, amount * 0.073))
      heads.setMatrixAt(i, matrix)
      heads.setColorAt(i, ring.clone().lerp(lit, amount))
      faces.setMatrixAt(i, matrix.multiply(offset.makeTranslation(0, 0, 0.015)))
      stems.setMatrixAt(i, matrix.multiply(offset.makeTranslation(0, 0, -0.121)))
    }
    heads.instanceMatrix.needsUpdate =
      faces.instanceMatrix.needsUpdate =
      stems.instanceMatrix.needsUpdate =
        true
    heads.instanceColor!.needsUpdate = true
    active.needsUpdate = true
    return true
  }
  return {
    advance,
    update(reg: Registration) {
      const drawn = new Set([
        ...reg.stops.map((n) => 'stop:' + n),
        ...reg.links.map((l) => 'link:' + l),
        ...reg.trem.map((t) => 'trem:' + t),
      ])
      controls.forEach((id, i) => {
        targets[i] = Number(drawn.has(id))
        if (targets[i] !== travel[i]) moving = true
      })
      if (travel[0] < 0) advance(0)
    },
  }
}

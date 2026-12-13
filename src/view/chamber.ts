import * as T from 'three'
import { Builder, oak, ebony, gold, brass, label } from './builder.ts'
import { rackLayout } from '../instrument/ranks.ts'
import { colours } from '../sound/voicing.ts'
import { note } from '../ui/keyboard.ts'
import type { Telemetry } from '../sound/engine.ts'

type Layout = ReturnType<typeof rackLayout>
const steel = '#8a8079',
  lead = '#bcbcb9',
  felt = '#7b1521'
const cube = new T.BoxGeometry()
function windStream() {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { clock: { value: 0 } },
    vertexShader: `
   varying vec2 coord;
   void main(){
    coord=uv;
    gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.);
   }`,
    fragmentShader: `
   uniform float clock;
   varying vec2 coord;
   void main(){
    float x=2.*coord.x-1.,y=coord.y;
    float wave=.47+.53*sin(23.*y-14.*clock+3.*sin(7.*x+clock*4.));
    float taper=exp(-3.5*x*x)*(1.-smoothstep(.1,1.,y));
    float jet=exp(-abs(y-.26)*14.)+wave*.34;
    gl_FragColor=vec4(1.,.53,.18,taper*(.43+jet)*smoothstep(0.,.21,y));
    #include <colorspace_fragment>
   }`,
  })
}
function chest(b: Builder, w: number) {
  b.bar(oak, 0, 0.77, 0, w, 0.63, 0.787, 1)
  b.bar('#170e0a', 0, 0.928, 0.397, w, 0.226, 0.018)
  b.bar('#402320', 0, 0.69, 0.402, w, 0.146, 0.046, 1)
  b.bar(felt, 0, 1.13, 0, w, 0.028, 0.61, 5)
  for (const y of [0.447, 0.77, 1.07]) {
    b.bar('#986132', 0, y, 0, w, 0.064, 0.839, 1)
    b.bar(gold, 0, y - 0.031, 0.417, w, 0.012, 0.013, 3)
  }
  for (let j = -8; j <= 8; j++) {
    b.bar('#754822', (j * w) / 17, 0.272, 0, 0.083, 0.544, 0.73, 1)
    for (const y of [0.78, 1.071]) b.add('bead', brass, [(j * w) / 17, y, 0.42], [0.029, 0.029, 0.019], 3)
  }
}
function row(b: Builder, layout: Layout, detailed: boolean) {
  for (const { pipe, length: h, diameter: d, capped, x } of layout.positions) {
    const reed = !!colours[pipe.tone].resonance
    const wooden = pipe.tone === 'wood'
    const y = 1.42
    b.add(
      wooden ? 'box' : reed ? 'taper' : 'round',
      wooden ? '#a86b3a' : lead,
      [x, y + h / 2, 0],
      [d, h, d],
      wooden ? 1 : 2,
    )
    b.add('taper', steel, [x, y - 0.143, 0], [d, 0.286, d], 2)
    b.add('round', brass, [x, 1.15, 0], [d * 0.38, 0.042, d * 0.38], 3)
    if (capped) {
      b.add('round', oak, [x, y + h, 0], [d * 1.04, 0.033, d * 1.04], 1)
      b.add('round', brass, [x, y + h + 0.045, 0], [d * 0.26, 0.068, d * 0.26], 3)
    } else {
      b.add('round', ebony, [x, y + h + 0.001, 0], [d * 0.949, 0.002, d * 0.949])
      b.add('round', steel, [x, y + h - 0.005, 0], [d * 1.035, 0.012, d * 1.035], 2)
    }
    if (reed) b.add('round', brass, [x, y - 0.024, 0], [d * 0.66, 0.175, d * 0.66], 3)
    else {
      b.bar(ebony, x, y + d * 0.123, d * 0.489, d * 0.637, d * 0.26, 0.007)
      b.bar(steel, x, y, d * 0.502, d * 0.716, 0.006, 0.008, 2)
      if (detailed)
        for (const sign of [-1, 1]) {
          b.beam(
            steel,
            [x + sign * d * 0.318, y + d * 0.264, d * 0.478],
            [x, y + d * 0.58, d * 0.476],
            0.0037,
            2,
          )
          b.bar(steel, x + sign * d * 0.34, y + d * 0.13, d * 0.479, 0.0032, 0.346 * d, d * 0.184, 2)
        }
    }
    if (!detailed) continue
    b.add('bead', brass, [x, 0.839, 0.437], [0.014, 0.014, 0.006], 3)
    b.add('round', gold, [x, 1.022, 0.418], [0.006, 0.149, 0.006], 3)
    b.bar(brass, x, 1.096, 0.3, 0.021, 0.006, 0.27, 3)
    if (pipe.key % 12 === 0) {
      const key = label(note(pipe.key), 0.079, 0.043, '#f5eacb')
      key.position.set(x, 0.695, 0.431)
      b.group.add(key)
    }
  }
}
export function chamber() {
  const b = new Builder()
  const w = 16
  // A walkable teaching model. The selected full-size rank sits across
  // the service passage from a second chest with fixed neighbouring ranks.
  for (let i = -41; i <= 41; i++) {
    b.bar(i % 3 ? '#865033' : '#734027', i * 0.2, -0.056, 1, w / 81, 0.11, 6, 1)
    for (const z of [0.5, 1.9]) b.add('round', brass, [i * 0.2, 0.001, z], [0.012, 0.004, 0.012], 3)
  }
  for (const side of [-1, 1]) {
    b.bar('#482613', side * 8, 7, 1, 0.13, 14, 6, 1)
    for (let j = -8; j <= 8; j++) {
      const x = j * 0.96
      b.bar('#472713', x, 7, 1 + 2.9 * side, 0.962, 14, 0.14, 1)
      b.bar('#845435', x, 5.65, 1 + 2.27 * side, 0.118, 11.3, 0.117, 1)
      if (j % 2 === 0) {
        if (side === -1) continue
        b.bar(oak, x, 3.56, 1.18, 0.138, 0.162, 1.65, 1)
        for (const z of [0.53, 1.83]) b.add('round', steel, [x, 8.7, z], [0.025, 10.24, 0.025], 3)
        b.bar(ebony, x, 3.442, 1.18, 0.21, 0.041, 1.42)
        b.bar('#ffdf9c', x, 3.408, 1.18, 0.114, 0.026, 1.31, 4)
        b.bar(gold, x, 3.425, 1.18, 0.132, 0.019, 1.37, 3)
      }
    }
    for (const y of [0.434, 2.651, 5.7, 8.7, 11.5]) b.bar(oak, 0, y, 1 + side * 2.48, w, 0.241, 0.175, 1)
  }
  b.bar('#311809', 0, 13.9, 1, w, 0.19, 6.1, 1)
  chest(b, 15.7)
  b.frame([0, 0, 2.35], Math.PI, () => chest(b, 15.7))
  const ranks: [
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
  ] = [
    [68, -0.58, 0],
    [9, -1.16, 0],
    [38, 2.35, Math.PI],
    [68, 2.91, Math.PI],
  ]
  for (const [n, z, a] of ranks) {
    const layout = rackLayout(n, 0)
    b.frame([0, 0, z], a, () => {
      b.bar(oak, 0, 1.024, 0, 15.71, 0.234, 0.59, 1)
      row(b, layout, false)
    })
  }
  const group = b.finish()
  const proxy = new T.InstancedMesh(cube, new T.MeshBasicMaterial(), 68)
  proxy.visible = false
  group.add(proxy)
  const lamp = windStream()
  const light = new T.InstancedMesh(new T.PlaneGeometry(), lamp, 68)
  const valves = new T.InstancedMesh(
    cube,
    new T.MeshStandardMaterial({ color: 0xab7240, roughness: 0.64 }),
    68,
  )
  valves.frustumCulled = false
  group.add(valves)
  light.frustumCulled = false
  group.add(light)
  let rack: T.Group | undefined,
    layout: Layout,
    code = -1
  const matrix = new T.Matrix4()
  function select(n: number, r: number) {
    if (n * 10 + r === code) return
    code = n * 10 + r
    layout = rackLayout(n, r)
    if (rack) {
      group.remove(rack)
      for (const mesh of rack.children) {
        if (mesh instanceof T.InstancedMesh) {
          mesh.dispose()
          mesh.material.dispose()
        } else if (mesh instanceof T.Mesh) {
          mesh.geometry.dispose()
          mesh.material.map?.dispose()
          mesh.material.dispose()
        }
      }
    }
    const build = new Builder()
    row(build, layout, true)
    rack = build.finish()
    group.add(rack)
    proxy.count = layout.positions.length
    for (const [i, { x, step, length, diameter }] of layout.positions.entries()) {
      const h = length + 0.7
      proxy.setMatrixAt(i, matrix.makeScale(step, h, diameter + 0.01).setPosition(x, 0.72 + h / 2, 0))
    }
    proxy.computeBoundingSphere()
  }
  let previous = 0
  const travel = new Float32Array(68)
  function animate(time: number, stats?: Telemetry) {
    const dt = Math.min(0.12, time - previous)
    previous = time
    lamp.uniforms.clock.value = time
    let count = 0
    valves.count = layout.positions.length
    for (const [i, { pipe, step, x, diameter: d }] of layout.positions.entries()) {
      const voice = stats?.speech[pipe.id]
      travel[i] += (Number(!!voice?.open) - travel[i]) * (1 - Math.exp(-dt * 34))
      const a = 0.53 * travel[i]
      matrix
        .makeRotationX(a)
        .scale(new T.Vector3(0.74 * step, 0.166, 0.034))
        .setPosition(x, 0.839 + 0.081 * Math.cos(a), 0.412 + 0.081 * Math.sin(a))
      valves.setMatrixAt(i, matrix)
      if (!voice || voice.level < 0.002) continue
      const k = Math.min(1, voice.level * 1.3)
      const h = d * 0.89 * k + 0.032 * k
      light.setMatrixAt(
        count++,
        matrix.makeScale(d * 1.28, h, 1).setPosition(x, 1.42 + h * 0.26, d * 0.54 + 0.003),
      )
    }
    valves.instanceMatrix.needsUpdate = true
    light.count = count
    light.instanceMatrix.needsUpdate = true
  }
  return {
    group,
    select,
    animate,
    position: (key: number) => layout.positions.find((p) => p.pipe.key === key)?.x,
    inspect(ray: T.Raycaster) {
      const hit = ray.intersectObject(proxy, false)[0]
      return hit && hit.instanceId !== undefined ? layout.positions[hit.instanceId].pipe : undefined
    },
  }
}

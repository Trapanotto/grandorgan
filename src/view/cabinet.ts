import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { rearViewMirror } from './mirror.ts'
import { Builder } from './builder.ts'
import { deskRise, deskScale } from './scale.ts'

// Keep the rails in the veneer draw call. The extra attribute carries
// height above the key bed and the horizontal position in natural notes.
export const pistonRail = 8

// Project the veneer along each board's longest axis in metres. The
// cross grain wraps around the rounded corners and under the lip.
export function cabinet(b: Builder, redraw: () => void) {
  const loader = new T.TextureLoader()
  function texture(file: string) {
    const map = loader.load('./materials/oak_veneer_01_' + file + '.jpg', redraw)
    map.wrapS = map.wrapT = T.RepeatWrapping
    map.anisotropy = 8
    return map
  }
  const oak = texture('diff_2k')
  oak.colorSpace = T.SRGBColorSpace
  const wood = new T.MeshStandardMaterial({
    map: oak,
    normalMap: texture('nor_gl_1k'),
    normalScale: new T.Vector2(0.22, 0.22),
    roughnessMap: texture('rough_1k'),
    roughness: 0.62,
    vertexColors: true,
    envMapIntensity: 0.84,
  })
  const boards: T.BufferGeometry[] = []
  const stock = b.batches.get('box:1') ?? []
  const rails = b.batches.get('box:' + pistonRail) ?? []
  for (const [id, board] of [...stock, ...rails].entries()) {
    const pos = new T.Vector3(),
      size = new T.Vector3(),
      rotation = new T.Quaternion()
    board.pose.decompose(pos, rotation, size)
    const { x: w, y: h, z: d } = size
    const radius = Math.min(0.012, Math.min(w, h, d) * 0.25)
    const g = new RoundedBoxGeometry(w, h, d, 2, radius)
    const { position, normal, uv } = g.attributes
    const paint = new T.BufferAttribute(new Float32Array(position.count * 3), 3)
    const rail = new T.BufferAttribute(new Float32Array(position.count * 2), 2)
    const tint = board.colour
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        y = position.getY(i),
        z = position.getZ(i)
      // Wood end-grain is darker, chamfers are worn and slightly lighter.
      const major = Math.max(w, h, d)
      const n = major === w ? normal.getX(i) : major === h ? normal.getY(i) : normal.getZ(i)
      const transverse = major === w ? y + z : major === h ? x + z : x + y
      const along = major === w ? x : major === h ? y : z
      const grain = deskScale / 1.28
      uv.setXY(i, transverse * grain + id * 0.317, along * grain + id * 0.547)
      rail.setXY(i, id === stock.length ? -1 : x / 0.057 + 18, id < stock.length ? -1 : y / h + 0.5)
      const edge = 1 - Math.max(Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i)))
      const wear = edge * (1.6 + 0.48 * Math.sin(along * 84 + id) + 0.31 * Math.sin(along * 143))
      const burnish = 1 + wear - 0.27 * Math.abs(n)
      paint.setXYZ(i, burnish * tint.r * 1.66, burnish * tint.g * 3.92, burnish * tint.b * 8.08)
    }
    g.setAttribute('color', paint)
    g.setAttribute('rail', rail)
    g.applyQuaternion(rotation).translate(...pos.toArray())
    boards.push(g)
  }
  if (boards.length) b.group.add(new T.Mesh(mergeGeometries(boards), wood))
  // The scalloped key cheeks are cut across the grain of the same stock.
  const cheek = new T.MeshPhysicalMaterial({
    map: wood.map,
    normalMap: wood.normalMap,
    normalScale: new T.Vector2(0.145, 0.145),
    color: new T.Color(0.57, 0.48, 0.39),
    roughness: 0.3,
    clearcoat: 0.74,
    clearcoatRoughness: 0.135,
    envMapIntensity: 1.14,
  })
  for (const mesh of b.group.children) {
    if (!(mesh instanceof T.Mesh) || !mesh.userData.keyCheek) continue
    const { position, uv } = mesh.geometry.attributes
    for (let i = 0; i < position.count; i++) {
      uv.setXY(
        i,
        (position.getY(i) + position.getX(i)) * 0.36 + mesh.position.y,
        position.getZ(i) * 0.36 + mesh.position.x,
      )
    }
    mesh.material = cheek
  }
  // The accidentals block light reflected from the white notes onto the
  // underside of each rail. The bottom row is in the shade of the key bed.
  wood.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute vec2 rail; varying vec2 vRail;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRail = rail;')
    shader.fragmentShader =
      'varying vec2 vRail;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        if (vRail.y >= 0.) {
          float aboveBed=smoothstep(.015,.96,vRail.y);
          float slot=mod(floor(vRail.x+.5),7.);
          float d=fract(vRail.x+.5)-.5;
          float sharp=(slot==0.||slot==3.)?0.:exp(-d*d*13.);
          float bounce=(1.-sharp)*smoothstep(.04,.42,vRail.y)*(1.-smoothstep(.48,1.,vRail.y));
          outgoingLight*=.105+.96*aboveBed;
          if(vRail.x>0.&&vRail.x<36.) outgoingLight+=vec3(.07,.052,.04)*bounce;
        }
        #include <opaque_fragment>
      `,
      )
  }
  b.batches.delete('box:1')
  b.batches.delete('box:' + pistonRail)
  const group = b.finish()
  // Apply lacquer and brass to the remaining instanced hardware.
  for (const child of group.children) {
    if (!(child instanceof T.InstancedMesh) || !(child.material instanceof T.ShaderMaterial)) continue
    const kind = child.material.uniforms.kind?.value
    if (kind === undefined || kind === 4) continue
    // The narrow lacquered panels reflect the room more sharply than the
    // shells, ferrules and buttons in front of them.
    child.material = new T.MeshStandardMaterial({
      roughness: kind === 7 ? 0.19 : kind === 3 ? 0.215 : kind === 1 ? 0.42 : 0.29,
      metalness: kind === 3 ? 0.8 : 0.04,
      envMapIntensity: kind === 3 ? 1.35 : kind === 7 ? 1.1 : 0.65,
    })
  }
  group.traverse((child) => {
    if (!(child instanceof T.Mesh)) return
    if (child.material instanceof T.MeshStandardMaterial) {
      child.castShadow = true
      child.receiveShadow = true
    }
  })
  return group
}

export function cabinetLight(root: T.Scene, renderer: T.WebGLRenderer) {
  // A diffuse fill from the auditorium, cool reflections in the black
  // panels and a warmer pool of light on the manuals.
  const env = new T.Scene()
  env.background = new T.Color(0x322621)
  const card = (xyz: [number, number, number], w: number, h: number, c: number, ev: number) => {
    const mesh = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(ev) }),
    )
    mesh.position.set(...xyz)
    mesh.lookAt(0, 0, 0)
    env.add(mesh)
  }
  card([0, 1, -0.2], 1.6, 0.11, 0xffedd0, 8)
  card([0, 0.42, -1], 1.47, 0.04, 0xfff1db, 4.7)
  // Long, narrow reflected strips travel down the bevels on the sharps.
  for (const side of [-1, 1]) card([side * 0.29, 0.73, -1], 0.046, 0.72, 0xfff6eb, 5.7)
  for (const s of [-1, 1]) card([s, 0.06, 0.31], 0.072, 1.83, 0xc0d5f8, 4.8)
  card([-0.86, 0.48, 0.3], 0.045, 0.76, 0xb4d7ff, 5)
  card([0.92, 0.54, 0.13], 0.12, 0.86, 0xffe6bc, 3)
  for (let i = 0; i < 3; i++) {
    card([0, 0.15 + i * 0.3, 1], 2.4, 0.04, 0xffdd9c, 2)
    for (const side of [-1, 1]) card([side * 0.56, 0.62 + i * 0.12, -0.51], 0.25, 0.06, 0xffe1ae, 5)
  }
  const pmrem = new T.PMREMGenerator(renderer)
  root.environment = pmrem.fromScene(env, 0.015, 0.01, 10, { size: 128 }).texture
  pmrem.dispose()
  env.children.forEach((c) => {
    if (c instanceof T.Mesh) {
      c.geometry.dispose()
      c.material.dispose()
    }
  })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const light = new T.SpotLight(0xfff7ed, 2.18, 3.4, 1.045, 0.52, 2)
  light.position.set(-0.24, 2.06, 4.23)
  light.target.position.set(0, 1, 3.8)
  light.castShadow = true
  light.shadow.mapSize.set(1536, 1536)
  light.shadow.camera.near = 0.16
  light.shadow.bias = -0.00016
  light.shadow.normalBias = 0.0016
  light.shadow.radius = 2
  const fill = new T.PointLight(0xdde8ff, 0.36, 2.6, 2)
  fill.position.set(0.55, 1.68, 4.28)
  const toe = new T.PointLight(0xffce88, 0.28, 1.4, 2)
  toe.position.set(0, 0.8, 4.48)
  root.add(light, light.target, fill, toe)
}

export function mirror(b: Builder, at: number) {
  const y = deskRise + 3.045,
    z = at - 0.47
  b.bar('#82512e', 0, y, z - 0.131, 2.59, 0.852, 0.22, 1)
  for (const s of [-1, 1]) {
    b.beam('#8f5532', [s * 0.47, y + 0.01, z - 0.011], [s * 0.96, y - 0.42, z - 0.011], 0.034, 1)
    b.bar('#7a4525', s * 1.04, y, z + 0.04, 0.13, 0.84, 0.36, 1)
  }
  b.bar('#a06c39', 0, y + 0.43, z + 0.05, 2.45, 0.11, 0.5, 1)
  const glass = rearViewMirror()
  glass.position.set(0, y, z + 0.073)
  b.group.add(glass)
  return glass
}
// Fine longitudinal striations, polished playing band and occlusion under
// the piston rail. A stable seed avoids changing a key's patina as it moves.
export function keyTop(sharp: boolean, pressed = false) {
  const key = new T.MeshStandardMaterial({
    color: pressed ? (sharp ? 0xb86921 : 0xe29e37) : sharp ? 0x110e11 : 0xfbfaf8,
    emissive: pressed ? 0x521d02 : 0,
    roughness: sharp ? 0.205 : 0.315,
    envMapIntensity: sharp ? 1.26 : 0.63,
  })
  if (sharp) key.defines = { ...key.defines, ACCIDENTAL: 1 }
  key.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 localKey; varying float wafer; varying vec2 neighbours;\n' +
      shader.vertexShader
        .replace(
          '#include <begin_vertex>',
          `
   #include <begin_vertex>
   localKey=position;
   wafer=fract(sin(modelMatrix[3].x*384.+floor(modelMatrix[3].z*9.)*13.)*4179.);
   // White notes repeat every seven. Neither E-F nor B-C has an accidental.
   float degree=mod(floor(modelMatrix[3].x/${(0.057 * deskScale).toFixed(8)}+18.),7.);
   neighbours=vec2(degree==0.||degree==3.?0.:1.,degree==2.||degree==6.?0.:1.);
  `,
        )
        .replace(
          '#include <beginnormal_vertex>',
          `
    #include <beginnormal_vertex>
    #ifdef ACCIDENTAL
      // Subtle crown camber across the width of polished ebony.
      objectNormal.x+=.092*(position.x/.016)*max(0.,objectNormal.y);
    #endif
        `,
        )
    shader.fragmentShader =
      'varying vec3 localKey; varying float wafer; varying vec2 neighbours;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
    #include <color_fragment>
    float kx=localKey.x, kz=localKey.z;
    #ifdef ACCIDENTAL
      float burnish=smoothstep(-.09,.06,kz);
      float recess=.19+.81*smoothstep(-.045,.067,kz);
    #else
      float burnish=exp(-175.*(kz-.09)*(kz-.09));
      float vein=sin(kx*2550.+sin(41.*kz+wafer*31.)*.7)*.009+sin(kx*711.+sin(14.*kz+wafer*9.)*.58)*.016;
      float rim=smoothstep(.023,.0275,abs(kx));
      float bevel=smoothstep(.014,.021,localKey.y);
      float sideShade=dot(neighbours,smoothstep(vec2(-.002),vec2(.018),vec2(-kx,kx)));
      float recess=(.205+.795*smoothstep(-.072,.056,kz))*(1.-.55*sideShade*(1.-smoothstep(.014,.041,kz)));
      diffuseColor.rgb*=vec3(1.,.997,.99)+vein+.054*(wafer-.5)-.206*rim;
      diffuseColor.rgb*=mix(vec3(.61,.54,.46),vec3(1.),bevel);
      diffuseColor.rgb*=1.-.28*exp(-abs(localKey.y-.012)*870.);
    #endif
    diffuseColor.rgb*=recess;
   `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
    #include <roughnessmap_fragment>
    roughnessFactor-=.084*burnish+.019*wafer;
   `,
        )
  }
  return key
}

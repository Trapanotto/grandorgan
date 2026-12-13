import * as T from 'three'
import { deskScale } from './scale.ts'

// Estimated dimensions. A shallow convex surface lets the organist see
// the stage and more than a narrow strip of the opposite boxes.
const a = 0.504,
  b = 0.282
const radius = 1.22 / deskScale
const sag = (x: number, y: number) => Math.sqrt(radius * radius - x * x - y * y) - radius

function silveredGlass() {
  const surface = new T.RingGeometry(0, 1, 128, 16).scale(a, b, 1)
  const { position, normal } = surface.attributes
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i)
    const z = sag(x, y)
    position.setZ(i, z)
    normal.setXYZ(i, x / radius, y / radius, 1 + z / radius)
  }
  return surface
}

function surround() {
  // Sweep the moulding along the edge of the glass with constant width,
  // following the varying depth of the ellipse where it meets the wood.
  const parts: T.Mesh[] = []
  for (const [offset, width, depth, relief, colour, metal] of [
    [0.027, 0.029, 0.034, 0, 0x492511, 0.06],
    [0.054, 0.008, 0.013, 0.009, 0x935f32, 0.48],
    [-0.004, 0.007, 0.01, 0.012, 0xdcb470, 0.64],
  ]) {
    const g = new T.TorusGeometry(1, 1, 16, 128)
    const { position, uv } = g.attributes
    for (let i = 0; i < position.count; i++) {
      const angle = uv.getX(i) * Math.PI * 2
      const phi = uv.getY(i) * Math.PI * 2
      const x = a * Math.cos(angle),
        y = b * Math.sin(angle)
      const n = new T.Vector2(x / (a * a), y / (b * b)).normalize()
      const distance = offset + width * Math.cos(phi)
      position.setXYZ(i, x + n.x * distance, y + n.y * distance, sag(x, y) + relief + depth * Math.sin(phi))
    }
    g.computeVertexNormals()
    parts.push(
      new T.Mesh(g, new T.MeshStandardMaterial({ color: colour, metalness: metal, roughness: 0.31 })),
    )
  }
  const back = new T.Mesh(
    new T.CylinderGeometry(1, 1, 0.095, 128).rotateX(Math.PI / 2).scale(a + 0.04, b + 0.04, 1),
    new T.MeshStandardMaterial({ color: 0x25140d, roughness: 0.57 }),
  )
  back.position.z = -0.097
  return [...parts, back]
}

// Render the reflected field of view into its own texture. The main
// camera's zoom and framing never determine the number of mirror pixels.
export function rearViewMirror() {
  const capture = new T.PerspectiveCamera(43, 1.6, 0.05, 110)
  const target = new T.WebGLRenderTarget(1024, 640, {
    samples: 4,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  })
  const projection = new T.Matrix4()
  const material = new T.ShaderMaterial({
    uniforms: { reflected: { value: target.texture }, projection: { value: projection } },
    vertexShader: `
      varying vec3 incident, surfaceNormal;
      varying vec2 oval;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        incident=p.xyz-cameraPosition;
        surfaceNormal=normalize(mat3(modelMatrix)*normal);
        oval=uv*2.-1.;
        gl_Position=projectionMatrix*viewMatrix*p;
      }
    `,
    fragmentShader: `
      varying vec3 incident, surfaceNormal;
      varying vec2 oval;
      uniform sampler2D reflected;
      uniform mat4 projection;
      void main(){
        vec3 n=normalize(surfaceNormal);
        vec3 eye=normalize(incident);
        vec3 ray=reflect(eye,n);
        vec4 projected=projection*vec4(ray,0.);
        vec2 coord=.5+.5*projected.xy/projected.w;
        vec3 light=texture2D(reflected,coord,.22).rgb;
        float grey=dot(light,vec3(.2126,.7152,.0722));
        float r=length(oval);
        float rim=smoothstep(.89,1.,r);
        float fresnel=pow(1.-clamp(-dot(eye,n),0.,1.),5.);
        // A neutral silver backing, slight loss at the glass and an
        // occluded rim. Do the attenuation in linear light.
        vec3 col=mix(vec3(grey),light,.79)*vec3(.68,.715,.73);
        col*=1.-.57*rim;
        col+=vec3(.008,.009,.01)*(.55+.45*oval.y+fresnel);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }
    `,
  })
  const glass = new T.Mesh(silveredGlass(), material)
  glass.name = 'console-mirror'
  // The two playing positions need different inclinations to keep the
  // conductor in sight. Looking around never steers the mirror.
  function setSeated(seated: boolean) {
    glass.rotation.x = T.MathUtils.degToRad(seated ? 8.5 : 2.4)
  }
  setSeated(false)
  glass.add(...surround())
  const axis = new T.Vector3(),
    center = new T.Vector3(),
    ray = new T.Vector3()
  const lastRay = new T.Vector3()
  function invalidate() {
    lastRay.set(0, 0, 0)
  }
  function observe(hall: T.Group) {
    // Only static auditorium geometry is in the rearward view. Avoid a
    // recursive pass over the instrument, its shadow maps and this mirror.
    glass.onBeforeRender = (renderer, _scene, eye) => {
      center.setFromMatrixPosition(glass.matrixWorld)
      axis.set(0, 0, 1).transformDirection(glass.matrixWorld)
      ray.subVectors(center, eye.position).normalize().reflect(axis)
      if (ray.dot(axis) <= 0 || ray.distanceToSquared(lastRay) < 0.0009) return
      capture.position.copy(center)
      capture.lookAt(center.add(ray))
      capture.updateMatrixWorld()
      projection.multiplyMatrices(capture.projectionMatrix, capture.matrixWorldInverse)
      const previous = renderer.getRenderTarget()
      const autoShadow = renderer.shadowMap.autoUpdate
      try {
        renderer.shadowMap.autoUpdate = false
        renderer.setRenderTarget(target)
        renderer.render(hall, capture)
        lastRay.copy(ray)
      } finally {
        renderer.setRenderTarget(previous)
        renderer.shadowMap.autoUpdate = autoShadow
      }
    }
  }
  return Object.assign(glass, { observe, invalidate, setSeated })
}

import * as T from 'three'
import { deskRise } from './scale.ts'
import type { Builder } from './builder.ts'

// Mutopia 1780, A4 edition. Model each leaf separately so the fold,
// page block and shadow at the spine hold up when looking from the side.
export function musicBook(b: Builder, rackZ: number, redraw: () => void) {
  const book = new T.Group()
  book.rotation.x = -0.21
  book.position.set(0, deskRise + 2.248, rackZ + 0.037)
  b.group.add(book)
  const width = 0.503,
    height = 0.712
  const binding = new T.Mesh(
    new T.BoxGeometry(2 * width + 0.04, height + 0.032, 0.016),
    new T.MeshStandardMaterial({ color: 0x601d17, roughness: 0.65 }),
  )
  book.add(binding)
  const leaves = [-1, 1].map((side) => {
    const block = new T.Mesh(
      new T.BoxGeometry(width - 0.005, height, 0.016),
      new T.MeshStandardMaterial({ color: 0xe0c59b }),
    )
    block.position.set((side * width) / 2, 0, 0.016)
    book.add(block)
    const sheet = new T.PlaneGeometry(width, height, 36, 1)
    const points = sheet.attributes.position
    for (let i = 0; i < points.count; i++) {
      const u = 0.5 + (side * points.getX(i)) / width
      const rise = 0.039 * (1 - Math.exp(-u * 16)) * (1 - u) ** 2 + 0.004 * u
      points.setZ(i, 0.025 + rise)
    }
    const ink = new T.ShaderMaterial({
      uniforms: { landscape: { value: 0 }, page: { value: null }, side: { value: side } },
      vertexShader: `
        varying vec2 coord;
        void main(){
          coord=uv;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        uniform sampler2D page;
        uniform float side,landscape;
        varying vec2 coord;
        void main(){
          float u=.5+side*(coord.x-.5);
          float light=.92-.41*exp(-u*22.)-.15*exp((u-1.)*12.)-.26*exp(-coord.y*22.);
          vec2 spread=vec2((coord.x+step(0.,side))*.5,coord.y);
          float paper=texture2D(page,mix(coord,spread,landscape)).r;
          vec3 col=mix(vec3(.026,.016,.012),vec3(1.,.865,.643)*light,pow(paper,2.65));
          gl_FragColor=vec4(col,1.);
          #include <colorspace_fragment>
        }`,
    })
    const page = new T.Mesh(sheet, ink)
    page.userData.book = true
    page.position.x = (side * width) / 2
    page.visible = false
    book.add(page)
    return page
  })
  let current: number | string = 0
  const loader = new T.TextureLoader()
  const loaded = new Map<number | string, Promise<T.Texture>>()
  function texture(number: number | string) {
    if (!loaded.has(number)) loaded.set(number, loader.loadAsync('./score/' + number + '.png'))
    return loaded.get(number)!
  }
  function open(number: number | string) {
    if (current === number) return
    current = number
    const wide = typeof number === 'string'
    Promise.all([texture(number), texture(wide ? number : number + 1)])
      .then((pages) => {
        if (current !== number) return
        leaves.forEach((leaf, i) => {
          const old = leaf.material.uniforms.page.value as T.Texture | null
          if (old && !pages.includes(old)) old.dispose()
          leaf.material.uniforms.landscape.value = wide ? 1 : 0
          pages[i].anisotropy = 4
          leaf.material.uniforms.page.value = pages[i]
          leaf.visible = true
        })
        redraw()
      })
      .catch(() => {
        loaded.delete(number)
        if (!wide) loaded.delete(number + 1)
        if (current === number) current = 0
      })
  }
  open(1)
  return open
}

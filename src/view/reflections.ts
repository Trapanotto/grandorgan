import * as T from 'three'

// A fixed stage light, the stationary casework and the hall. Neither the
// player's hands nor the console mirror are part of either capture.
export function stageLighting(renderer: T.WebGLRenderer, room: T.Group, hall: T.Group, facade: T.Group) {
  const capture = new T.Scene()
  capture.background = new T.Color('#180f0d')
  // The lamp is suspended below the acoustic discs. A directional sun
  // would throw disc-shaped shadows across the entire case.
  const light = new T.PerspectiveCamera(78, 1, 2, 48)
  light.position.set(-4, 14, 25)
  light.lookAt(0, 8, 3)
  const size = 2048
  const shadow = new T.WebGLRenderTarget(size, size, {
    depthTexture: new T.DepthTexture(size, size, T.UnsignedIntType),
  })
  const depth = new T.MeshDepthMaterial({ side: T.DoubleSide, colorWrite: false })
  const radiance = new T.WebGLCubeRenderTarget(256, {
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  })
  const probe = new T.CubeCamera(0.08, 95, radiance)
  probe.position.set(0, 10, 3.25)
  const matrix = new T.Matrix4()
  return () => {
    const previous = renderer.getRenderTarget()
    capture.add(hall, facade)
    try {
      capture.overrideMaterial = depth
      renderer.setRenderTarget(shadow)
      renderer.render(capture, light)
      renderer.setRenderTarget(previous)
      capture.overrideMaterial = null
      matrix.multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse)
      capture.traverse((object) => {
        if (!(object instanceof T.Mesh) || !(object.material instanceof T.ShaderMaterial)) return
        const u = object.material.uniforms
        if (!u.stageMap) return
        u.stageMap.value = shadow.depthTexture
        u.stageLight.value = matrix
        u.shadowStep.value = 1 / size
      })
      capture.remove(facade)
      probe.update(renderer, capture)
      facade.traverse((object) => {
        if (!(object instanceof T.Mesh) || !(object.material instanceof T.ShaderMaterial)) return
        const u = object.material.uniforms
        if (u.kind?.value !== 2 && u.kind?.value !== 3) return
        u.reflectedHall.value = radiance.texture
        u.probeOrigin.value.copy(probe.position)
        u.probeActive.value = 1
      })
    } finally {
      room.add(hall, facade)
      renderer.setRenderTarget(previous)
    }
  }
}

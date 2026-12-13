import * as T from 'three'
import type { Builder, XYZ } from './builder.ts'

export function pistonBuilder(b: Builder) {
  const buttons = new Map<string, T.Group>()
  const caps = new Map<string, T.MeshStandardMaterial>()
  const rim = new T.MeshStandardMaterial({ color: 0xa6834b, roughness: 0.24, metalness: 0.78 })
  const turned = (profile: number[][]) =>
    new T.LatheGeometry(
      profile.map(([r, h]) => new T.Vector2(r, h)),
      24,
    ).rotateX(Math.PI / 2)
  const socket = turned([
    [0.034, -0.008],
    [0.034, 0],
    [0.032, 0.005],
    [0.03, 0.007],
    [0.027, 0.007],
    [0.025, 0.005],
    [0.025, -0.008],
  ])
  const stem = turned([
    [0.022, -0.017],
    [0.024, -0.012],
    [0.025, 0.007],
    [0.0245, 0.012],
    [0.023, 0.015],
  ])
  const face = new T.CircleGeometry(0.023, 24)
  const ivory = new T.MeshStandardMaterial({ color: 0xe5d7bc, roughness: 0.22 })
  function add(id: string, caption: string, centre: XYZ, scale = 1) {
    const button = new T.Group()
    button.position.set(...centre)
    button.scale.setScalar(scale)
    button.rotation.x = -0.26
    button.userData.action = id
    const cap = new T.Group()
    const body = new T.Mesh(stem, ivory)
    body.position.z = 0.009
    if (!caps.has(caption)) {
      const c = document.createElement('canvas')
      c.width = c.height = 128
      const ctx = c.getContext('2d')!
      const gradient = ctx.createRadialGradient(53, 45, 8, 64, 64, 65)
      gradient.addColorStop(0, '#fffbef')
      gradient.addColorStop(0.85, '#f3e8d4')
      gradient.addColorStop(1, '#d5b58d')
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, 128, 128)
      ctx.font = 'bold 76px Georgia'
      ctx.textAlign = 'center'
      ctx.fillStyle = caption === '0' ? '#9d2019' : '#231410'
      ctx.fillText(caption, 64, 88, 104)
      const map = new T.CanvasTexture(c)
      map.colorSpace = T.SRGBColorSpace
      caps.set(
        caption,
        new T.MeshStandardMaterial({ map, roughness: 0.34, emissive: 0x181613, emissiveMap: map }),
      )
    }
    const front = new T.Mesh(face, caps.get(caption))
    front.position.z = 0.024
    cap.add(body, front)
    cap.userData.action = id
    button.add(new T.Mesh(socket, rim), cap)
    buttons.set(id, cap)
    b.group.add(button)
  }
  return {
    add,
    push(id: string, on: boolean) {
      buttons.get(id)!.position.z = on ? -0.016 : 0
    },
  }
}

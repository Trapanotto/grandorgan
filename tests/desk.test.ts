import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { presets } from '../src/instrument/action.ts'
import { black } from '../src/instrument/spec.ts'
import { consoleModel } from '../src/view/console.ts'
import { benchEye, playerEye, playerField, playerPitch } from '../src/view/positions.ts'
import { stallsLevel } from '../src/view/walk.ts'

// Only texture painting needs the DOM. Keep the entire desk, including
// its opaque casing, in the same raycast as the working controls.
function makeDesk() {
  const skip = () => {}
  const gradient = () => ({ addColorStop: skip })
  const context = {
    createRadialGradient: gradient,
    createLinearGradient: gradient,
    fillRect: skip,
    fillText: skip,
    save: skip,
    restore: skip,
    translate: skip,
    rotate: skip,
  }
  const document = {
    createElement: () => ({ getContext: () => context }),
    createElementNS: () => ({ addEventListener: skip }),
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document')
  Object.defineProperty(globalThis, 'document', { value: document, configurable: true })
  try {
    return consoleModel(skip)
  } finally {
    if (original) Object.defineProperty(globalThis, 'document', original)
    else Reflect.deleteProperty(globalThis, 'document')
  }
}

test('the mirror shows the conductor’s stand and the rear boxes from both playing positions', () => {
  const desk = makeDesk()
  const mirror = desk.glass
  // Centre of the music tray on the podium, and the first tier of boxes.
  const tray = new T.Vector3(0, stallsLevel + 0.289 + 0.998, 19.365)
  const box = new T.Vector3(0, 5, 60)
  for (const position of [playerEye, benchEye]) {
    const eye = new T.Vector3(...position)
    mirror.setSeated(position === benchEye)
    desk.group.updateMatrixWorld(true)
    const centre = mirror.getWorldPosition(new T.Vector3())
    const cast = new T.Raycaster()
    const seen = (y: number) => {
      const point = centre.clone()
      point.y += y
      cast.set(eye, point.sub(eye).normalize())
      const hit = cast.intersectObject(desk.group, true)[0]
      assert.equal(hit.object.name, 'console-mirror')
      const normal = hit.normal!.transformDirection(mirror.matrixWorld)
      const reflected = cast.ray.direction.clone().reflect(normal)
      assert.ok(reflected.z > 0)
      return (target: T.Vector3) => hit.point.y + (reflected.y * (target.z - hit.point.z)) / reflected.z
    }
    const lower = seen(-0.095),
      middle = seen(0),
      upper = seen(0.095)
    assert.ok(lower(tray) < tray.y && tray.y < middle(tray))
    assert.ok(middle(box) < box.y && box.y < upper(box))
  }
})

test('manual keys, drawknobs, thumb pistons and expression dials are reachable from the standing view', () => {
  const desk = makeDesk()
  desk.update([], presets[0], 'Great')
  desk.group.updateMatrixWorld(true)
  const aspect = 16 / 9
  const camera = new T.PerspectiveCamera(playerField(aspect), aspect, 0.035, 130)
  camera.position.set(...playerEye)
  camera.rotation.set(playerPitch, 0, 0, 'YXZ')
  camera.updateMatrixWorld()
  const ray = new T.Raycaster()
  function firstHit(point: T.Vector3, label: string) {
    const screen = point.project(camera)
    assert.ok(
      Math.abs(screen.x) < 1 && Math.abs(screen.y) < 1 && Math.abs(screen.z) < 1,
      label + ' outside view',
    )
    ray.setFromCamera(new T.Vector2(screen.x, screen.y), camera)
    const hit = ray.intersectObjects(desk.group.children, true)[0]
    assert.ok(hit, label + ' missed')
    return hit
  }
  const keys = desk.keys.filter((key) => !key.userData.pedal)
  assert.equal(keys.length, 244)
  for (const key of keys) {
    const { manual, midi } = key.userData
    const label = manual + ' ' + midi
    const touch = black(midi) ? new T.Vector3(0, 0.0305, 0.063) : new T.Vector3(0, 0.0225, 0.108)
    assert.ok(firstHit(key.localToWorld(touch), label).object === key, label + ' obstructed')
  }
  const faces = desk.group.getObjectByName('drawknob-faces')
  assert.ok(faces instanceof T.InstancedMesh)
  assert.equal(faces.count, 172)
  const pose = new T.Matrix4()
  for (let i = 0; i < faces.count; i++) {
    faces.getMatrixAt(i, pose)
    const point = new T.Vector3().applyMatrix4(pose).applyMatrix4(faces.matrixWorld)
    const id: string = faces.userData.controls[i]
    const hit = firstHit(point, id)
    assert.ok(
      hit.instanceId !== undefined && hit.object.userData.controls?.[hit.instanceId] === id,
      id + ' obstructed',
    )
  }
  const dials = desk.group.children.filter((child) => child.name === 'expression-dial')
  const pistons = desk.group.children.filter(
    ({ userData }) =>
      userData.action?.startsWith('piston:') ||
      (userData.action?.startsWith('divisional:') && !userData.action.startsWith('divisional:Pedal:')),
  )
  assert.equal(dials.length, 3)
  assert.equal(pistons.length, 60)
  for (const control of [...dials, ...pistons]) {
    const id = control.userData.action
    const point = new T.Vector3(0, 0, control.name === 'expression-dial' ? 0 : 0.024)
    const hit = firstHit(control.localToWorld(point), id)
    assert.equal(hit.object.parent?.userData.action, id)
  }
})

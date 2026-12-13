import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { auditorium } from './hall.ts'
import { stageLighting } from './reflections.ts'
import { panorama, referenceFrame, fitField } from './survey.ts'
import { frontage } from './facade.ts'
import { consoleModel } from './console.ts'
import { cabinetLight } from './cabinet.ts'
import { performer } from './performer.ts'
import { chamber } from './chamber.ts'
import { cutaway } from './cutaway.ts'
import type { XYZ } from './builder.ts'
import type { Action, Key, Pipe } from '../instrument/action.ts'
import { pistonRow } from '../instrument/pistons.ts'
import type { Audio } from '../sound/audio.ts'
import { stop, stopTitle, type Manual, type Box } from '../instrument/spec.ts'
import { note } from '../ui/keyboard.ts'
import { t } from '../ui/text.ts'
import { finish } from './finish.ts'
import { dimensions } from '../instrument/dimensions.ts'

import {
  atDesk,
  interior,
  initialView,
  playerEye,
  playerField,
  playerPitch,
  benchEye,
  benchPitch,
  firstPerson,
  type FirstPerson,
  type View,
} from './positions.ts'
import { walkHeight, walkStep, passageStep } from './walk.ts'
const poses: Record<Exclude<View, FirstPerson>, [XYZ, XYZ, number]> = {
  panorama,
  front: [[0, 8.9, 29.3], [0, 10.6, 0], 45.5],
  gallery: [[15.5, 13.75, 30.1], [0, 8, 3], 42],
  stage: [[-6.9, 3.3, 14.9], [0.52, 8.45, 1], 62],
  audience: [[0, 4.05, 5], [0, 10, 38], 65],
  dome: [[-5, 9.3, 35.5], [1.5, 23.7, 22], 73],
  pedalboard: [[0, 1.017, 4.746], [0, 0.286, 4.235], 48],
  facade: [[-2.74, 6.64, 9.22], [0.6, 9.33, 1.45], 54],
  crown: [[8.6, 18.22, 12.6], [0, 14.34, 0], 44],
  pedestal: [[0, 1.55, 5.86], [0, 0.835, 4], 51],
  left: [[-0.1, 1.32, 4.76], [-0.66, 1.095, 3.8], 41],
  right: [[0.1, 1.32, 4.76], [0.66, 1.095, 3.8], 41],
  inside: [[0, 6.2, 16.7], [0, 4.96, 0], 37],
}
export function scene(
  canvas: HTMLCanvasElement,
  action: Action,
  audio: Audio,
  play: (source: string, key?: Key) => void,
  operate: (id: string) => void,
  audition: (pointer: number, pipe?: Pipe) => void,
  swell: (box: Box, v: number, gesture: object) => void,
) {
  const tip = document.getElementById('tip')!
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65))
  const root = new T.Scene()
  root.background = new T.Color('#180f0d')
  const room = new T.Group()
  const desk = consoleModel(() => {
      dirty = true
    }),
    inside = cutaway()
  let passage: ReturnType<typeof chamber> | undefined
  const hall = auditorium(),
    facade = frontage()
  desk.glass.observe(hall)
  const lightStage = stageLighting(renderer, room, hall, facade)
  let lit = false
  room.add(hall, facade, desk.group)
  let player: ReturnType<typeof performer> | undefined
  let perform = false
  function showPerformer(enabled: boolean) {
    if (enabled && !player) {
      player = performer(desk.keys)
      player.group.position.copy(desk.group.position)
      player.group.scale.copy(desk.group.scale)
      room.add(player.group)
      player.update(action.score, [])
    }
    perform = enabled
    dirty = true
  }
  cabinetLight(root, renderer)
  const ambient = new T.HemisphereLight(0xfff1e2, 0xa77454, 0.78)
  root.add(room, inside.group, ambient)
  const spot = new T.DirectionalLight(0xffefde, 0.52)
  spot.position.set(1, 6, 4)
  root.add(spot)
  const camera = new T.PerspectiveCamera(42, 1, 0.035, 130)
  const render = finish(renderer, camera, root)
  const orbit = new OrbitControls(camera, canvas)
  orbit.enableDamping = true
  orbit.dampingFactor = 0.12
  orbit.minDistance = 0.22
  orbit.maxDistance = 50
  orbit.maxPolarAngle = Math.PI * 0.586
  let view: View = initialView,
    dirty = true,
    moving = false
  const goal = new T.Vector3(),
    target = new T.Vector3()
  const manualCamera = () => {
    moving = false
    dirty = true
  }
  orbit.addEventListener('start', manualCamera)
  orbit.addEventListener('change', () => {
    dirty = true
  })
  const pressed = new Set<number>()
  const steps = new Set<string>()
  let returnTo: { position: T.Vector3; pitch: number; yaw: number; zoom: number } | undefined
  const inReach = () => view === 'walk' && camera.position.z < 5.85 && Math.abs(camera.position.x) < 1.22
  const playable = () => atDesk(view) || inReach()
  const clearWalk = () => steps.clear()
  window.addEventListener('blur', clearWalk)
  function changeStep(code: string, down: boolean) {
    if (view !== 'walk' && view !== 'passage') return
    if (down) steps.add(code)
    else steps.delete(code)
  }
  let looking: { id: number; x: number; y: number; book: boolean } | undefined
  let reading = false
  let magnification = 1
  function look(pitch: number, yaw: number) {
    camera.rotation.set(T.MathUtils.clamp(pitch, -1.51, 1.51), yaw, 0, 'YXZ')
    camera.getWorldDirection(orbit.target).add(camera.position)
    dirty = true
  }
  function focusPlayer() {
    camera.fov = reading
      ? Math.max(20, T.MathUtils.radToDeg(2 * Math.atan(0.205 / camera.aspect)))
      : playerField(
          camera.aspect,
          magnification * (view === 'walk' || view === 'passage' ? 0.6 : view === 'bench' ? 0.84 : 1),
        )
    camera.updateProjectionMatrix()
    dirty = true
  }
  function zoom(direction: number) {
    manualCamera()
    if (view === 'pedalboard') {
      camera.fov = T.MathUtils.clamp(camera.fov * 1.22 ** direction, 24, 72)
      camera.updateProjectionMatrix()
      return
    }
    if (firstPerson(view)) {
      if (reading) {
        magnification =
          Math.tan(T.MathUtils.degToRad(playerField(camera.aspect) / 2)) /
          Math.tan(T.MathUtils.degToRad(camera.fov / 2))
        reading = false
      }
      magnification = T.MathUtils.clamp(magnification / 1.22 ** direction, 0.5, 5)
      focusPlayer()
      return
    }
    camera.position
      .sub(orbit.target)
      .multiplyScalar(1.22 ** direction)
      .add(orbit.target)
  }
  const field = (v: Exclude<View, FirstPerson>, fov: number) =>
    fitField(
      fov,
      camera.aspect,
      v === 'panorama'
        ? referenceFrame.width / referenceFrame.height
        : v === 'inside'
          ? 1.48
          : atDesk(v)
            ? 1.53
            : 1.3,
    )
  function go(next: View, instant = false) {
    if (next === 'bench' && view === 'walk')
      returnTo = {
        position: camera.position.clone(),
        pitch: camera.rotation.x,
        yaw: camera.rotation.y,
        zoom: magnification,
      }
    const restore = view === 'bench' && next === 'walk' ? returnTo : undefined
    if (next !== 'bench') returnTo = undefined
    tip.hidden = true
    reading = false
    cancelGestures()
    canvas.style.cursor = 'grab'
    instant ||=
      next === 'pedalboard' ||
      view === 'pedalboard' ||
      interior(next) !== interior(view) ||
      (next !== view && interior(view)) ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    view = next
    desk.glass.setSeated(view === 'bench')
    orbit.enabled = !firstPerson(view) && !pressed.size && view !== 'pedalboard'
    inside.group.visible = view === 'inside'
    if (view === 'passage' && !passage) {
      passage = chamber()
      root.add(passage.group)
    }
    if (passage) passage.group.visible = view === 'passage'
    room.visible = !inside.group.visible && view !== 'passage'
    ambient.intensity = inside.group.visible ? 2.4 : 0.78
    spot.intensity = inside.group.visible ? 1.6 : 0.52
    if (firstPerson(view)) {
      moving = false
      if (restore) camera.position.copy(restore.position)
      else if (view === 'passage') camera.position.set(0, 1.56, 1.445)
      else if (view === 'walk') camera.position.set(0, walkHeight(8.2) + 1.56, 8.2)
      else if (view === 'bench') camera.position.set(...benchEye)
      else camera.position.set(...playerEye)
      magnification = restore?.zoom ?? 1
      if (restore) look(restore.pitch, restore.yaw)
      else
        look(
          view === 'bench' ? benchPitch : view === 'walk' ? 0.31 : view === 'passage' ? -0.138 : playerPitch,
          0,
        )
      focusPlayer()
      return
    }
    const [eye, focus, fov] = poses[view]
    target.set(...focus)
    goal.set(...eye)
    camera.fov = field(view, fov)
    camera.updateProjectionMatrix()
    moving = !instant
    if (instant) {
      camera.position.copy(goal)
      orbit.target.copy(target)
    }
    dirty = true
  }
  new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    if (firstPerson(view)) focusPlayer()
    else {
      if (view !== 'pedalboard') camera.fov = field(view, poses[view][2])
      camera.updateProjectionMatrix()
      dirty = true
    }
  }).observe(canvas)
  const cast = new T.Raycaster()
  function aim(e: PointerEvent) {
    const rect = canvas.getBoundingClientRect()
    cast.setFromCamera(
      new T.Vector2(
        (2 * (e.clientX - rect.left)) / rect.width - 1,
        1 - (2 * (e.clientY - rect.top)) / rect.height,
      ),
      camera,
    )
  }
  function pick(e: PointerEvent): Key | string | undefined {
    aim(e)
    const hit = cast.intersectObjects(desk.group.children, true)[0]
    if (!hit) return
    if (hit.object.parent?.userData.action) return hit.object.parent.userData.action
    const data = hit.object.userData
    if (data.book && firstPerson(view)) return view === 'walk' ? 'sit' : 'book'
    if (hit.instanceId !== undefined) return data.controls?.[hit.instanceId]
    if (data.manual) return { manual: data.manual, midi: data.midi }
  }
  const testing = new Set<number>()
  function pipeAtPointer(e: PointerEvent) {
    aim(e)
    return view === 'passage' ? passage?.inspect(cast) : inside.inspect(cast)
  }
  const shoes = new Map<number, { box: Box; y: number; initial: number }>()
  function strike(e: PointerEvent, key?: Key) {
    play('desk' + e.pointerId, key ? { manual: key.manual, midi: key.midi } : undefined)
  }
  canvas.addEventListener('contextmenu', (e) => {
    if (firstPerson(view)) e.preventDefault()
  })
  canvas.addEventListener(
    'wheel',
    (e) => {
      if ((!firstPerson(view) && view !== 'pedalboard') || !e.deltaY) return
      e.preventDefault()
      zoom(T.MathUtils.clamp(e.deltaY / (e.deltaMode === 0 ? 100 : 3), -1, 1))
    },
    { passive: false },
  )
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (interior(view) && e.button === 0) {
        const pipe = pipeAtPointer(e)
        if (pipe) {
          e.stopImmediatePropagation()
          testing.add(e.pointerId)
          canvas.setPointerCapture(e.pointerId)
          audition(e.pointerId, pipe)
          return
        }
      }
      if (!atDesk(view) && view !== 'walk' && view !== 'passage') return
      const key = e.button === 0 && playable() ? pick(e) : undefined
      if (!key || key === 'book') {
        if (firstPerson(view) && !looking) {
          e.stopImmediatePropagation()
          tip.hidden = true
          looking = { id: e.pointerId, x: e.clientX, y: e.clientY, book: key === 'book' }
          canvas.setPointerCapture(e.pointerId)
          canvas.style.cursor = 'grabbing'
        }
        return
      }
      if (typeof key === 'string') {
        e.stopImmediatePropagation()
        const [part, value] = key.split(':')
        if (part === 'stop' && e.shiftKey && stop(+value).feet) {
          operate('inspect:' + value)
        } else if (part === 'shoe') {
          const box = value as Box
          canvas.setPointerCapture(e.pointerId)
          shoes.set(e.pointerId, { box, y: e.clientY, initial: action.reg.shutters[box] })
        } else {
          if (part === 'piston' || part === 'divisional') {
            desk.push(key, true)
            dirty = true
            setTimeout(() => {
              desk.push(key, false)
              dirty = true
            }, 220)
          }
          operate(key)
        }
        return
      }
      orbit.enabled = false
      pressed.add(e.pointerId)
      canvas.setPointerCapture(e.pointerId)
      strike(e, key)
    },
    true,
  )
  canvas.addEventListener('pointermove', (e) => {
    if (looking?.id === e.pointerId) {
      if (looking.book && Math.hypot(e.clientX - looking.x, e.clientY - looking.y) < 4) return
      looking.book = false
      const scale = T.MathUtils.degToRad(camera.fov) / canvas.clientHeight
      look(
        camera.rotation.x + (e.clientY - looking.y) * scale,
        camera.rotation.y + (e.clientX - looking.x) * scale,
      )
      looking.x = e.clientX
      looking.y = e.clientY
      return
    }
    if (interior(view) && (!e.buttons || testing.has(e.pointerId))) {
      const pipe = pipeAtPointer(e)
      if (testing.has(e.pointerId)) audition(e.pointerId, pipe)
      canvas.style.cursor = pipe ? 'pointer' : 'grab'
      tip.hidden = !pipe
      if (!pipe) return
      const d = dimensions(pipe)
      const hz =
        audio.stats?.speech[pipe.id]?.hz ?? pipe.hz * (audio.concert / 440) * 2 ** (pipe.detune / 1200)
      tip.textContent =
        note(pipe.key) +
        ' · ' +
        hz.toFixed(1) +
        ' Hz · ≈ ' +
        d.length.toFixed(3) +
        ' m · Ø ' +
        (d.diameter * 1000).toFixed(1) +
        ' mm'
      tip.style.left = Math.max(4, Math.min(innerWidth - tip.offsetWidth - 8, e.clientX + 14)) + 'px'
      tip.style.top = e.clientY - 45 + 'px'
      return
    }
    const shoe = shoes.get(e.pointerId)
    if (shoe) {
      const value = Math.max(0, Math.min(1, shoe.initial + (shoe.y - e.clientY) / 120))
      swell(shoe.box, value, shoe)
      tip.textContent = shoe.box + ' · ' + Math.round(value * 100) + '%'
      return
    }
    const hit = playable() ? pick(e) : undefined
    if (pressed.has(e.pointerId)) strike(e, typeof hit === 'string' ? undefined : hit)
    if (hit === 'book') {
      canvas.style.cursor = reading ? 'zoom-out' : 'zoom-in'
      tip.hidden = true
      return
    }
    canvas.style.cursor = hit ? 'pointer' : 'grab'
    tip.hidden = !hit
    if (!hit) return
    if (typeof hit === 'string') {
      const [kind, value, index] = hit.split(':')
      if (kind === 'stop') {
        const s = stop(+value)
        tip.textContent =
          (action.reg.stops.includes(+value) ? '✓ ' : '') + value + ' · ' + s.division + ' · ' + stopTitle(s)
      } else if (kind === 'divisional') {
        const p = pistonRow(value as Manual)[+index]
        tip.textContent =
          p.division +
          ' · ' +
          (p.slot
            ? t('combination') + ' ' + p.slot
            : p.fixed
              ? p.fixed.map((n) => stop(n).name).join(' + ')
              : t('cancel'))
      } else if (kind === 'advance' || kind === 'back' || kind === 'sit') tip.textContent = t(kind)
      else if (kind === 'shoe') tip.textContent = value + ' · ' + t('swell') + ' ↕'
      else if (kind === 'piston') tip.textContent = t('saved') + ' ' + value
      else tip.textContent = kind === 'trem' ? value + ' · ' + t('trem') : value.replace('-', ' → ')
    } else tip.textContent = hit.manual + ' · ' + note(hit.midi)
    tip.style.left = Math.max(4, Math.min(innerWidth - tip.offsetWidth - 8, e.clientX + 14)) + 'px'
    tip.style.top = e.clientY - 45 + 'px'
  })
  canvas.addEventListener('pointerleave', () => (tip.hidden = true))
  const release = (e: PointerEvent) => {
    if (looking?.id === e.pointerId) {
      if (looking.book && e.type === 'pointerup') {
        reading = !reading
        magnification = 1
        look(
          reading
            ? T.MathUtils.degToRad(view === 'bench' ? -3.8 : -16.7)
            : view === 'bench'
              ? benchPitch
              : playerPitch,
          0,
        )
        focusPlayer()
      }
      looking = undefined
      canvas.style.cursor = 'grab'
    }
    if (testing.delete(e.pointerId)) audition(e.pointerId)
    shoes.delete(e.pointerId)
    if (!pressed.delete(e.pointerId)) return
    strike(e)
    if (!pressed.size && !firstPerson(view) && view !== 'pedalboard') orbit.enabled = true
  }
  function cancelGestures() {
    clearWalk()
    tip.hidden = true
    looking = undefined
    shoes.clear()
    for (const pointer of testing) audition(pointer)
    testing.clear()
    for (const pointer of pressed) play('desk' + pointer)
    pressed.clear()
    orbit.enabled = !firstPerson(view) && view !== 'pedalboard'
    canvas.style.cursor = 'grab'
  }
  canvas.addEventListener('lostpointercapture', release)
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)
  go(initialView, true)
  let last = performance.now()
  const direction = new T.Vector3()
  canvas.addEventListener('webglcontextrestored', () => {
    dirty = true
    lit = false
    desk.glass.invalidate()
  })
  function draw(t: number) {
    const dt = Math.min(0.05, Math.max(0, (t - last) / 1000))
    last = t
    if (desk.advance(dt)) dirty = true
    if (
      player?.advance(
        perform && (view === 'player' || view === 'bench' || (view === 'pedalboard' && !moving)),
        dt,
        view === 'pedalboard',
      )
    )
      dirty = true
    if ((view === 'walk' || view === 'passage') && steps.size) {
      const step = (view === 'walk' ? walkStep : passageStep)(
        camera.position.x,
        camera.position.z,
        camera.rotation.y,
        Number(steps.has('ArrowUp')) - Number(steps.has('ArrowDown')),
        Number(steps.has('ArrowRight')) - Number(steps.has('ArrowLeft')),
        dt,
      )
      camera.position.set(step.x, step.y, step.z)
      look(camera.rotation.x, camera.rotation.y)
    }
    if (moving) {
      const blend = 1 - Math.exp(-dt * 12)
      camera.position.lerp(goal, blend)
      orbit.target.lerp(target, blend)
      if (camera.position.distanceTo(goal) < 0.01 && orbit.target.distanceTo(target) < 0.01) {
        camera.position.copy(goal)
        orbit.target.copy(target)
        moving = false
      }
    }
    if (!firstPerson(view)) orbit.update()
    if (view === 'passage' && passage) {
      passage.animate(t / 1000, audio.stats)
      dirty = true
    }
    if (view === 'inside') {
      inside.animate(t / 1000, audio.stats)
      dirty = true
    }
    if (dirty) {
      if (view !== 'inside') {
        camera.getWorldDirection(direction)
        const { x, y, z } = camera.position
        audio.listen({
          x,
          y: view === 'passage' ? 7.6 : y,
          z: view === 'passage' ? 1.7 + z : z,
          yaw: Math.atan2(-direction.x, -direction.z),
        })
      }
      if (!lit && room.visible && (!atDesk(view) || camera.rotation.x > -0.16)) {
        lightStage()
        desk.glass.invalidate()
        lit = true
      }
      render()
      dirty = false
    }
    requestAnimationFrame(draw)
  }
  requestAnimationFrame(draw)
  return {
    go,
    cancelGestures,
    changeStep,
    clearWalk,
    showPerformer,
    playFrame: (notes: Key[], upcoming: Key[], split: boolean) => player?.update(notes, upcoming, split),
    openScore: desk.openScore,
    select: (n: number, r: number, metric: boolean) => {
      if (view === 'passage') passage?.select(n, r)
      else inside.select(n, r, metric)
      dirty = true
    },
    examine: (key: number) => {
      const x = passage?.position(key)
      if (view !== 'passage' || x === undefined) return
      camera.position.set(x, 1.56, 1.07)
      look(-0.223, 0)
      magnification = 1.57
      focusPlayer()
    },
    keys: (manual: Manual, slot: number) => {
      desk.showSlot(slot)
      desk.update(action.keys, action.reg, manual)
      dirty = true
    },
    zoom,
  }
}

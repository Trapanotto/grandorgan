import { hall, hallCentre } from '../view/scale.ts'

export type Listener = { x: number; y: number; z: number; yaw: number }

// A pair of virtual sources either side of the central pipe flats.
// Mirrored sources approximate the first return from each major surface.
// The reference delay at the console is subtracted for keyboard response.
export function paths({ x, y, z, yaw }: Listener) {
  const sourceY = 7.6,
    sourceZ = 1.7
  const distances = (sx: number, sy = sourceY, sz = sourceZ) => Math.hypot(sx - x, sy - y, sz - z)
  const d = distances(0)
  const direct = Math.max(0, (d - 6.8) / 343)
  const dx = Math.cos(yaw),
    dz = -Math.sin(yaw)
  const origin = Math.max(8, d)
  const side = (sx: number) =>
    Math.max(-0.96, Math.min(0.96, ((sx - x) * dx + (sourceZ - z) * dz) / Math.max(0.01, distances(sx))))
  const l = side(-3.6),
    r = side(3.6)
  const direction = (-x * dz + (z - sourceZ) * dx) / Math.max(0.01, d)
  const forward = Math.max(0, direction)
  const rear = Math.max(0, -direction)
  const lateral = (l + r) / 2
  const travel = (dist: number) => Math.max(0.004, (dist - d) / 343)
  const width = hall.width
  const back = hallCentre + hall.length / 2
  const early = [
    distances(-10.2, 4.8, -1),
    distances(11.4, 5.1, -1.8),
    distances(-2.4, sourceY, -10),
    distances(2.4, sourceY, -12),
    distances(-width, 8.5),
    distances(width, 8.5),
    distances(-5.6, 44 - sourceY),
    distances(6.1, 46 - sourceY),
    distances(-6, 7, 2 * back - sourceZ),
    distances(6, 6, 2 * back - sourceZ),
  ].map(travel)
  const widthFactor = Math.min(1, 8 / origin)
  const gain = (8 / origin) ** 0.43 * (1 - 0.1 * rear)
  // Mid/side matrix keeps the summed level stable as the apparent source narrows.
  return {
    early,
    direct,
    lateral,
    cross: widthFactor * dx,
    left: gain * Math.sqrt(1 - lateral * 0.82),
    right: gain * Math.sqrt(1 + lateral * 0.82),
    cutoff: (16200 - 5200 * rear) * (1 - 0.48 * (1 - widthFactor)) * (0.94 + 0.06 * forward),
    roomGain: 1 + Math.min(0.23, (origin - 8) * 0.009),
    reflect: Math.cos(yaw),
  }
}

type Path = ReturnType<typeof paths>
export class Perspective {
  directL = new Float32Array(128)
  directR = new Float32Array(128)
  private l: Float32Array
  private r: Float32Array
  private rate: number
  private cursor = 0
  private prevL = 0
  private prevR = 0
  private next?: Path
  private prior?: Path
  private target?: Path
  private blend = 0
  constructor(rate: number) {
    this.rate = rate
    this.l = new Float32Array(Math.ceil(rate * 0.4))
    this.r = new Float32Array(this.l.length)
  }
  set(listener: Listener) {
    this.next = paths(listener)
    const limit = this.l.length - 3
    this.next.direct = Math.min(this.next.direct * this.rate, limit)
    this.next.early = this.next.early.map((t) => Math.min(limit - this.next!.direct, t * this.rate))
    if (!this.target) this.prior = this.target = this.next
  }
  process(left: Float32Array, right: Float32Array, wet: number) {
    if (!this.next || !this.target || !this.prior) return false
    if (this.blend >= 1 && this.next !== this.target) {
      this.prior = this.target
      this.target = this.next
      this.blend = 0
    }
    const a = this.prior,
      b = this.target
    const { l, r, rate } = this
    const older = a.direct,
      newer = b.direct
    const jump = Math.abs(older - newer) > rate * 0.004
    const coefficient = (f: number) => 1 - Math.exp((-2 * Math.PI * f) / rate)
    const alpha = coefficient(a.cutoff),
      beta = coefficient(b.cutoff)
    const size = l.length
    const count = left.length
    if (count !== this.directL.length) {
      this.directL = new Float32Array(count)
      this.directR = new Float32Array(count)
    }
    const fade = 1 / (0.039 * rate)
    let p = this.cursor
    for (let i = 0; i < count; i++) {
      l[p] = left[i]
      r[p] = right[i]
      const t = (this.blend = Math.min(1, this.blend + fade))
      // A continuous path follows one travelling wavefront. Only a jump
      // between viewpoints needs a crossfade between separate wavefronts.
      const delay = older + (newer - older) * t
      const j = (p + size - Math.floor(jump ? older : delay)) % size
      const k = jump ? (p + size - Math.floor(newer)) % size : j === 0 ? size - 1 : j - 1
      const f = jump ? t : delay - Math.floor(delay)
      const wetL = l[j] + (l[k] - l[j]) * f,
        wetR = r[j] + (r[k] - r[j]) * f
      const mid = (wetL + wetR) * 0.5,
        side = (wetL - wetR) * 0.5 * (a.cross + (b.cross - a.cross) * t)
      const pass = alpha + (beta - alpha) * t
      this.prevL += ((a.left + (b.left - a.left) * t) * (mid + side) - this.prevL) * pass
      this.prevR += ((a.right + (b.right - a.right) * t) * (mid - side) - this.prevR) * pass
      const room = a.roomGain + (b.roomGain - a.roomGain) * t
      let el = 0,
        er = 0
      for (let tap = 0; tap < 10; tap += 2) {
        const weight = tap === 0 ? 0.28 : tap === 2 ? 0.21 : tap === 4 ? 0.155 : tap === 6 ? 0.125 : -0.075
        const pa = (j + size - Math.round(a.early[tap])) % size
        const pb = (j + size - Math.round(a.early[tap + 1])) % size
        const qa = ((jump ? k : j) + size - Math.round(b.early[tap])) % size
        const qb = ((jump ? k : j) + size - Math.round(b.early[tap + 1])) % size
        el += weight * ((1 - t) * l[pa] + t * l[qa])
        er += weight * ((1 - t) * r[pb] + t * r[qb])
      }
      const normal = 0.5 + 0.5 * (a.reflect + (b.reflect - a.reflect) * t)
      this.directL[i] = this.prevL * (1 - 0.52 * wet) + wet * (normal * el + (1 - normal) * er)
      this.directR[i] = this.prevR * (1 - 0.52 * wet) + wet * (normal * er + (1 - normal) * el)
      // Keep the reverberant wavefield broadly distributed even off axis.
      left[i] = room * wetL
      right[i] = room * wetR
      if (++p === size) p = 0
    }
    this.cursor = p
    return true
  }
}

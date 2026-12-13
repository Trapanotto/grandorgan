import { boxes, type Box } from '../instrument/spec.ts'
import { sample, type Pipe, type Change, type Registration } from '../instrument/action.ts'
import { dimensions } from '../instrument/dimensions.ts'
import { colours, period, band, type Bank } from './voicing.ts'
import { Wind } from './wind.ts'
import { Room } from './room.ts'
import type { Listener } from './listener.ts'

export interface Mix {
  concert: number
  volume: number
  room: number
  decay?: number
}
export interface Speech {
  hz: number
  open: boolean
  level: number
}
export interface Telemetry {
  trunk: number
  pressure: number[]
  load: number[]
  peak: number
  speech: Record<number, Speech>
}
export type Command =
  { change: Change; control: Pick<Registration, 'shutters' | 'trem'>; mix: Mix; seek?: boolean } | 'panic'

class Voice {
  pipe: Pipe
  table: Float32Array | undefined
  phase: number
  closing = Infinity
  release() {
    this.closing = this.delay + Math.max(0.008, this.age)
  }
  age = 0
  foot = 0
  amplitude = 0
  envelope = 0
  left: number
  right: number
  channel: number
  pitch: number
  frequency = 0
  open = false
  rate: number
  reed: boolean
  rise: number
  fall: number
  flow: number
  noise = 0
  modeX = 0
  modeY = 0
  lip = 0
  driftRate: number
  mode: number
  loss: number
  colour: number
  slow = 0
  strikePitch?: number
  seed: number
  delay: number
  constructor(pipe: Pipe, rate: number, bank: Bank) {
    this.pipe = pipe
    this.rate = rate
    const { hz, detune, tone, pan, id } = pipe
    this.seed = id
    this.table = bank[tone]?.[band(hz)]
    this.phase = sample(id * 3) * period
    this.pitch = hz * 2 ** (detune / 1200)
    this.left = Math.sqrt((1 - pan) * 0.5)
    this.right = Math.sqrt((1 + pan) * 0.5)
    this.channel = pipe.box ? boxes.indexOf(pipe.box) + 1 : 0
    this.reed = !!colours[tone]?.resonance
    const { diameter, length, capped } = dimensions(pipe)
    const mouth = diameter / length
    this.mode = this.reed ? colours[tone].resonance! : this.pitch * (capped ? 3 : 2) * (1 + 0.085 * mouth)
    this.loss = Math.exp((-Math.PI * (this.reed ? 120 : 13 + 0.029 * this.mode)) / rate)
    this.driftRate = 1.7 + sample(id * 7) * 2.5 + sample(pipe.number * 17)
    this.colour = (this.reed ? 9200 : 4900) * (0.82 + 0.36 * sample(id * 13))
    this.rise = (colours[tone]?.rise || 0.003) * (0.83 + 0.34 * sample(id * 5)) * (230 / hz) ** 0.32
    this.fall = 0.014 * (260 / hz) ** 0.4
    this.flow = pipe.percussion ? 0 : (this.reed ? 1.4 : 1) * pipe.gain ** 0.65 * (diameter / 0.067) ** 0.46
    this.delay = 0.004 + sample(id * 19) * 0.006 + Math.min(0.022, 0.47 / hz)
  }
  render(l: Float32Array, r: Float32Array, n: number, pressure: number, tuning: number) {
    const dt = n / this.rate
    this.age += dt
    const table = this.table
    const open = (this.open = this.age < this.closing && this.age >= this.delay)
    if (!table) return this.strike(l, r, n, tuning)
    this.foot += ((open ? pressure : 0) - this.foot) * (1 - Math.exp(-dt / (open ? 0.006 : 0.009)))
    const target = Math.max(0, this.foot - 0.14) / 0.86
    const tau = target > this.envelope ? this.rise : this.fall
    this.envelope += (target - this.envelope) * (1 - Math.exp(-dt / tau))
    const p = this.pipe
    const level = this.envelope * p.gain
    const delta = (level - this.amplitude) / n
    const transient = open ? Math.max(0, this.foot - this.envelope) : 0
    const air = p.hz < 4500 ? (this.reed ? 0.047 : 0.11) * transient + 0.0048 : 0
    const bend = (pressure - 1) * (this.reed ? 0.028 : 0.069) - transient * (this.reed ? 0.012 : 0.006)
    const drift =
      0.00028 * Math.sin(this.age * this.driftRate + p.id) + 0.00013 * Math.sin(this.age * 7.1 + p.chest)
    this.frequency = this.pitch * tuning * (1 + bend + drift)
    const step = (period * this.frequency) / this.rate
    let phase = this.phase,
      amp = this.amplitude,
      noise = this.noise,
      seed = this.seed
    // Excite the next mode of the bore with turbulent jet noise and
    // changing foot pressure. The resonator coasts through key release.
    let mx = this.modeX,
      my = this.modeY,
      body = this.slow
    const theta = 2 * Math.PI * Math.min(0.43, (this.mode * tuning * (1 + bend)) / this.rate)
    const a = this.loss * Math.cos(theta),
      b = this.loss * Math.sin(theta)
    const drive = Math.sqrt(1 - this.loss * this.loss) * air
    const edge = 0.11 * (this.foot - this.lip)
    this.lip = this.foot
    const brightness =
      1 -
      Math.exp((-2 * Math.PI * Math.max(2.6 * p.hz, this.colour * (0.21 + 0.79 * this.envelope))) / this.rate)
    for (let i = 0; i < n; i++) {
      const idx = phase | 0
      const tone = table[idx] + (table[idx + 1] - table[idx]) * (phase - idx)
      body += brightness * (tone - body)
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0
      const jet = seed / 2147483648
      noise += (jet - noise) * 0.36
      const prev = mx
      mx = a * prev - b * my + drive * jet + (i === 0 ? edge : 0)
      my = b * prev + a * my
      amp += delta
      const out = (0.34 * tone + 0.66 * body + air * noise + mx) * amp
      l[i] += out * this.left
      r[i] += out * this.right
      phase += step
      if (phase >= period) phase -= period
    }
    this.phase = phase
    this.seed = seed
    this.amplitude = level
    this.noise = noise
    this.modeX = mx
    this.modeY = my
    this.slow = body
    return this.age < this.closing || level > 0.00009
  }
  strike(l: Float32Array, r: Float32Array, n: number, tuning: number) {
    const drum = this.pipe.tone === 'drum',
      bells = this.pipe.tone === 'bells'
    const decay = drum ? 7 : bells ? 1.45 : 2.8
    // Once struck, a bell or drum coasts at its original tuning.
    const hz = (this.strikePitch ??= this.pitch * tuning)
    for (let i = 0; i < n; i++) {
      const t = Math.max(0, this.age - (n - i) / this.rate)
      const phase = t * Math.PI * 2 * hz + (drum ? 6 * (1 - Math.exp(-32 * t)) : 0)
      const gain = this.pipe.gain * Math.exp(-t * decay) * Math.min(1, 600 * t)
      let x =
        Math.sin(phase) + 0.44 * Math.sin(phase * (drum ? 1.58 : bells ? 2.76 : 2.01)) * Math.exp(-2 * t)
      if (hz * 4.13 < this.rate * 0.46) x += 0.32 * Math.sin(phase * 4.13) * Math.exp(-4 * t)
      l[i] += gain * x * this.left
      r[i] += gain * x * this.right
    }
    return this.age * decay < 10
  }
}

export class Engine {
  voices = new Map<number, Voice>()
  ringing: Voice[] = []
  trim = 1
  wind = new Wind()
  rate: number
  bank: Bank
  room: Room
  private listener?: Listener
  listen(pose: Listener) {
    this.listener = pose
    this.room.perspective.set(pose)
  }
  trem = new Set<string>()
  shutters: Record<Box, number> = { Orchestral: 1, Solo: 1, Swell: 1 }
  mix: Mix = { volume: 0.7, room: 0.38, concert: 440 }
  peak = 0
  gain = 0
  tuning = 1
  channels = Array.from({ length: 8 }, () => new Float32Array(128))
  state = new Float64Array(8)
  aperture = new Float64Array(3).fill(1)
  demand = new Float64Array(7)
  constructor(rate: number, bank: Bank) {
    this.rate = rate
    this.bank = bank
    this.room = new Room(rate)
  }
  send(message: Command) {
    if (message === 'panic') {
      this.voices.clear()
      this.ringing = []
      this.trim = 1
      this.room = new Room(this.rate)
      if (this.listener) this.listen(this.listener)
      this.state.fill(0)
      return
    }
    const { change, control, mix } = message
    if (message.seek) this.room.dampTail()
    this.trem = new Set(control.trem)
    this.shutters = control.shutters
    this.mix = mix
    for (const id of change.release) {
      const v = this.voices.get(id)
      if (v) v.release()
    }
    for (const pipe of change.start) {
      const old = this.voices.get(pipe.id)
      if (old && !pipe.percussion) {
        old.closing = Infinity
        old.age = old.delay
      } else {
        if (old) {
          if (this.ringing.length >= 32) this.ringing.shift()
          this.ringing.push(old)
        }
        this.voices.set(pipe.id, new Voice(pipe, this.rate, this.bank))
      }
    }
  }
  telemetry(): Telemetry {
    const speech: Record<number, Speech> = {}
    for (const v of this.voices.values()) {
      if (!v.pipe.percussion) speech[v.pipe.id] = { hz: v.frequency, open: v.open, level: v.envelope }
    }
    const data = {
      trunk: this.wind.trunk.pressure,
      pressure: Array.from(this.wind.pressure),
      load: Array.from(this.demand),
      peak: this.peak,
      speech,
    }
    this.peak = 0
    return data
  }
  render(left: Float32Array, right: Float32Array) {
    const n = left.length,
      dt = n / this.rate
    if (this.channels[0].length !== n) this.channels = this.channels.map(() => new Float32Array(n))
    const bus = this.channels
    for (const channel of bus) channel.fill(0)
    this.tuning += (this.mix.concert / 440 - this.tuning) * (1 - Math.exp(-dt / 0.04))
    for (const v of this.voices.values()) {
      this.wind.load[v.pipe.chest] += v.flow * v.foot
    }
    this.demand.set(this.wind.load)
    this.wind.advance(dt, this.trem)
    for (let j = this.ringing.length - 1; j >= 0; j--) {
      const v = this.ringing[j],
        k = v.channel * 2
      if (!v.render(bus[k], bus[k + 1], n, 1, this.tuning)) this.ringing.splice(j, 1)
    }
    let power = 0
    for (const v of this.voices.values()) {
      const k = v.channel * 2
      if (!v.render(bus[k], bus[k + 1], n, this.wind.pressure[v.pipe.chest], this.tuning))
        this.voices.delete(v.pipe.id)
      power += v.amplitude * v.amplitude
    }
    left.set(bus[0])
    right.set(bus[1])
    for (let i = 0; i < 3; i++) {
      this.aperture[i] += (this.shutters[boxes[i]] - this.aperture[i]) * (1 - Math.exp(-dt / 0.074))
      const open = this.aperture[i]
      const pass = 1 - Math.exp((-2 * Math.PI * 520 * 30 ** open) / this.rate)
      const gain = 0.14 + 0.86 * open ** 1.55
      const a = 2 * i + 2,
        b = a + 1
      let x = this.state[a],
        y = this.state[b]
      for (let j = 0; j < n; j++) {
        x += (bus[a][j] - x) * pass
        y += (bus[b][j] - y) * pass
        left[j] += x * gain
        right[j] += y * gain
      }
      this.state[a] = x
      this.state[b] = y
    }
    this.room.apply(left, right, this.mix.room, this.mix.decay)
    const target = this.mix.volume ** 1.4
    const desired = (1 + power / 21) ** -0.34
    const ramp = ((desired - this.trim) * (1 - Math.exp(-dt / (desired < this.trim ? 0.011 : 0.4)))) / n
    for (let i = 0; i < n; i++) {
      this.gain += (target - this.gain) * 0.004
      this.trim += ramp
      left[i] = limit(this.gain * this.trim * 0.115 * left[i])
      right[i] = limit(this.gain * this.trim * 0.115 * right[i])
      this.peak = Math.max(this.peak, Math.abs(left[i]), Math.abs(right[i]))
    }
  }
}

function limit(x: number) {
  const peak = Math.abs(x)
  return peak < 0.72 ? x : Math.sign(x) * (0.72 + 0.26 * Math.tanh((peak - 0.72) / 0.26))
}

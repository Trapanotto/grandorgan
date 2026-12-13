import { Perspective } from './listener.ts'
// Four serial all-pass filters scatter each reflection without disturbing
// its spectrum. Different tap lengths on each side keep the tail wide.
class Diffuser {
  lines: Float32Array[]
  head = new Uint32Array(4)
  constructor(rate: number, ms: number[]) {
    this.lines = ms.map((t) => new Float32Array(Math.round((t * rate) / 1000)))
  }
  process(x: number) {
    for (let j = 0; j < 4; j++) {
      const line = this.lines[j],
        i = this.head[j]
      const y = line[i] - x * 0.62
      line[i] = x + y * 0.62
      this.head[j] = i + 1 === line.length ? 0 : i + 1
      x = y
    }
    return x
  }
}

export const acoustics = {
  hall: { room: 0.42, decay: 3.7 },
  cathedral: { room: 0.6, decay: 7.6 },
}

// Pairwise sums and differences form a 16-channel orthogonal Hadamard
// transform. Its normalization (1/4) is included in the loop gains.
function scatter(x: Float64Array) {
  for (let stride = 1; stride < 16; stride *= 2) {
    for (let base = 0; base < 16; base += 2 * stride) {
      for (let i = base; i < base + stride; i++) {
        const a = x[i],
          b = x[i + stride]
        x[i] = a + b
        x[i + stride] = a - b
      }
    }
  }
}

export class Room {
  perspective: Perspective
  private lines: Float32Array[]
  private heads = new Uint32Array(16)
  private state = new Float64Array(16)
  private bass = new Float64Array(16)
  private bassCoeff: number
  private field = new Float64Array(16)
  private gain = new Float64Array(16)
  private target = new Float64Array(16)
  private damping: number
  private earlyL: Float32Array
  private earlyR: Float32Array
  private offset: number[]
  private cursor = 0
  private diffuseL: Diffuser
  private diffuseR: Diffuser
  private rate: number
  private wet = 0
  private decay = 0
  constructor(rate: number) {
    this.rate = rate
    this.perspective = new Perspective(rate)
    this.bassCoeff = 1 - Math.exp((-2 * Math.PI * 205) / rate)
    const times = [
      37.31, 53.07, 78.37, 46.93, 68.21, 89.83, 42.67, 57.71, 82.63, 61.43, 48.97, 95.11, 39.73, 72.79, 64.31,
      51.13,
    ]
    this.lines = times.map((t) => new Float32Array(Math.round((t * rate) / 1000)))
    this.damping = 1 - Math.exp((-2 * Math.PI * 8450) / rate)
    this.earlyL = new Float32Array(Math.round(rate * 0.09))
    this.earlyR = new Float32Array(this.earlyL.length)
    this.offset = [16.2, 21.4, 31.9, 37.7, 45.8, 53.3, 67.1, 74.6].map((t) => Math.round((rate * t) / 1000))
    this.diffuseL = new Diffuser(rate, [4.07, 6.53, 11.89, 17.17])
    this.diffuseR = new Diffuser(rate, [4.79, 8.03, 10.67, 15.37])
  }
  dampTail() {
    // On a timeline jump suppress recirculation for a moment. Already
    // travelling reflections arrive normally instead of being cut mid-wave.
    this.gain.fill(0)
  }
  apply(left: Float32Array, right: Float32Array, wet: number, decay = 3.7) {
    const { lines, heads, state, field, gain, offset, earlyL, earlyR } = this
    if (decay !== this.decay) {
      const seconds = Math.max(0.5, Math.min(12, decay))
      for (let j = 0; j < 16; j++) {
        this.target[j] = 0.25 * 10 ** ((-3 * lines[j].length) / (this.rate * seconds))
      }
      if (!this.decay) {
        gain.set(this.target)
        this.wet = wet
      }
      this.decay = decay
    }
    const smooth = 1 - Math.exp(-left.length / (this.rate * 0.12))
    for (let j = 0; j < 16; j++) gain[j] += (this.target[j] - gain[j]) * smooth
    const len = earlyL.length
    const spatial = this.perspective.process(left, right, this.wet)
    for (let i = 0; i < left.length; i++) {
      this.wet += (wet - this.wet) * 0.0014
      const p = this.cursor
      earlyL[p] = left[i]
      earlyR[p] = right[i]
      this.cursor = p + 1 === len ? 0 : p + 1
      // Staggered lateral, opposite-wall and ceiling returns.
      const a = earlyL[(p + len - offset[0]) % len],
        b = earlyR[(p + len - offset[1]) % len]
      const c = earlyR[(p + len - offset[2]) % len],
        d = earlyL[(p + len - offset[3]) % len]
      const e = earlyL[(p + len - offset[4]) % len],
        f = earlyR[(p + len - offset[5]) % len]
      const g = earlyR[(p + len - offset[6]) % len],
        h = earlyL[(p + len - offset[7]) % len]
      const inL = this.diffuseL.process(c * 0.8 + g * 0.6) * 0.115
      const inR = this.diffuseR.process(d * 0.8 + h * 0.6) * 0.115
      for (let j = 0; j < 16; j++) {
        state[j] += (lines[j][heads[j]] - state[j]) * this.damping
        this.bass[j] += (state[j] - this.bass[j]) * this.bassCoeff
        // The bass persists longer than high-frequency energy lost at surfaces.
        field[j] = state[j] + (this.bass[j] * 0.052 - state[j] * 0.032) * (1 - 4 * this.target[j])
      }
      const lateL = field[0] - field[2] + field[4] - field[6] - field[8] + field[10] - field[12] + field[14]
      const lateR = field[1] + field[3] - field[5] - field[7] + field[9] + field[11] - field[13] - field[15]
      scatter(field)
      for (let j = 0; j < 16; j++) {
        const line = lines[j],
          k = heads[j]
        const input = j & 1 ? inR : inL
        line[k] = field[j] * gain[j] + ((0x69c3 >> j) & 1 ? input : -input)
        heads[j] = k + 1 === line.length ? 0 : k + 1
      }
      const dry = 1 - 0.52 * this.wet
      if (spatial) {
        left[i] = this.perspective.directL[i] + this.wet * 0.93 * lateL
        right[i] = this.perspective.directR[i] + this.wet * 0.93 * lateR
        continue
      }
      left[i] = dry * left[i] + this.wet * (0.38 * a + 0.27 * c + 0.17 * e - 0.12 * g + 0.93 * lateL)
      right[i] = dry * right[i] + this.wet * (0.38 * b + 0.27 * d + 0.17 * f - 0.12 * h + 0.93 * lateR)
    }
  }
}

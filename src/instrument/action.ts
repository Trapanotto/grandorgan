import {
  divisions,
  home,
  highKey,
  secondGreat,
  stop,
  type Division,
  type Manual,
  type Stop,
  type Box,
} from './spec.ts'

export interface Registration {
  stops: number[]
  links: string[]
  trem: Box[]
  shutters: Record<Box, number>
}
export function registration(numbers: number[] = [], links: string[] = [], trem: Box[] = []): Registration {
  return { stops: numbers, links, trem, shutters: { Orchestral: 0.88, Swell: 0.91, Solo: 1 } }
}
export const presets = [
  registration([11, 38, 77, 102, 124]),
  registration([11, 48, 52, 53, 76, 77, 100, 101, 123, 126], ['Swell-Great']),
  registration([9, 11, 37, 38, 69, 75, 79, 98, 102, 104, 122, 131]),
  registration([7, 9, 16, 37, 40, 66, 69, 71, 79, 80, 84, 86, 98, 104, 108, 122, 135], ['Great-Pedal']),
  registration([9, 11, 38, 61, 71, 77, 98, 102, 113, 122, 132], ['Swell-Great'], ['Swell']),
  registration(
    [
      2, 6, 8, 11, 16, 25, 37, 40, 45, 46, 66, 69, 70, 72, 75, 78, 79, 80, 84, 86, 88, 90, 91, 92, 96, 98,
      103, 104, 108, 110, 116, 117, 118, 122, 138, 139, 146, 147,
    ],
    ['Great-Pedal', 'Swell-Great', 'Solo-Great'],
  ),
]
type Filter = (s: Stop) => boolean
type Link = { id: string; target: Manual; accepts: Filter }
const transfer = (source: Manual, target: Manual): Link => ({
  id: source + '-' + target,
  target,
  accepts: (s) => home[s.division] === source,
})
export const transfers: Link[] = [
  transfer('Choir', 'Pedal'),
  transfer('Great', 'Pedal'),
  transfer('Swell', 'Pedal'),
  transfer('Solo', 'Pedal'),
  transfer('Swell', 'Choir'),
  transfer('Solo', 'Choir'),
  transfer('Choir', 'Great'),
  transfer('Swell', 'Great'),
  transfer('Solo', 'Great'),
  transfer('Solo', 'Swell'),
  { id: 'Reeds-Choir', target: 'Choir', accepts: (s) => s.number >= 90 && s.number <= 95 },
  { id: 'Great II-Choir', target: 'Choir', accepts: (s) => secondGreat.has(s.number) },
  { id: 'Bombard-Choir', target: 'Choir', accepts: (s) => s.number >= 138 && s.number <= 144 },
  { id: 'Tubas-Choir', target: 'Choir', accepts: (s) => s.number >= 145 },
]
export const octaves = [
  'Orchestral +',
  'Orchestral −',
  'Orchestral off',
  'Swell +',
  'Solo +',
  'Solo −',
  'Solo off',
  'Bombard +',
]
export const links = [...transfers.map((l) => l.id), ...octaves]
export interface Key {
  manual: Manual
  midi: number
}
export interface Pipe {
  id: number
  number: number
  rank: number
  key: number
  division: Division
  chest: number
  box: Box | null
  hz: number
  tone: string
  gain: number
  pan: number
  detune: number
  percussion: boolean
}
export type Change = { start: Pipe[]; release: number[] }
const pitch = (k: number) => 440 * 2 ** ((k - 69) / 12)
const mutation: Record<number, number> = {
  1: 1,
  8: 2,
  10: 2.5,
  12: 3,
  15: 4,
  17: 5,
  19: 6,
  21: 7,
  22: 8,
  26: 12,
  29: 16,
  31: 20,
  33: 24,
  36: 32,
}
const position = [-0.1, -0.16, -0.45, 0, 0.44, 0.26, -0.32]
export const sample = (n: number) => {
  const x = Math.sin(n * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

export function enclosure(n: number): Box | null {
  if (n === 27 || (n >= 96 && n <= 120)) return 'Swell'
  if (n >= 48 && n <= 63) return 'Orchestral'
  if (n >= 121 && n <= 144) return 'Solo'
  return null
}
// A physical pipe has a single pitch, level and location regardless of
// which drawstop, octave coupler or manual reached it.
export function pipeAt(s: Stop, key: number, rank: number): Pipe | null {
  if ((s.number === 53 || s.number === 126) && rank === 1 && key < 48) return null
  if (s.number === 36) key = 36
  const id = s.number * 1024 + rank * 128 + key
  const chest = divisions.indexOf(s.division)
  const ratio = s.intervals.length ? mutation[s.intervals[rank]] : 1
  let hz = (pitch(key) * ratio * 8) / (s.feet || 8)
  if (s.intervals.length > 1) while (hz > 8200) hz /= 2
  if (s.tone === 'drum') hz = 48
  if (s.tone === 'carillon') hz *= 2
  const celeste = s.number === 101 ? 7 : rank === 1 ? (s.number === 53 ? 8 : s.number === 126 ? -6 : 0) : 0
  return {
    id,
    number: s.number,
    rank,
    key,
    chest,
    box: enclosure(s.number),
    division: s.division,
    hz,
    tone: s.tone,
    percussion: !s.feet,
    gain: (s.strength / Math.sqrt(s.intervals.length || 1)) * Math.min(1.6, (300 / hz) ** 0.22),
    pan: position[chest] + (key % 2 ? 1 : -1) * Math.min(0.28, 0.05 + Math.abs(96 - key) * 0.003),
    detune: celeste + (sample(s.number) - 0.5) * 2.3 + (sample(id) - 0.5) * 1.5,
  }
}
function offsets(s: Stop, active: Set<string>) {
  const d = s.division
  const result: number[] = active.has(d + ' off') ? [] : [0]
  if (active.has(d + ' −')) result.push(-12)
  const limited = d === 'Swell' || d === 'Bombard'
  if (
    active.has(d + ' +') &&
    (!limited || (!s.intervals.length && [4, 8, 16].includes(s.feet) && s.number < 145))
  )
    result.push(12)
  return result
}

export function resolve(reg: Registration, keys: Iterable<Key>) {
  const voices = new Map<number, Pipe>()
  const active = new Set(reg.links)
  const coupled = transfers.filter((t) => active.has(t.id))
  for (const { manual, midi } of keys) {
    if (!Number.isInteger(midi) || midi < 36 || midi > highKey(manual)) continue
    for (const n of reg.stops) {
      const drawn = stop(n)
      if (home[drawn.division] !== manual && !coupled.some((t) => t.target === manual && t.accepts(drawn)))
        continue
      const source = drawn.source ? stop(drawn.source) : drawn
      for (const shift of offsets(drawn, active)) {
        const k = midi + shift
        if (k < 36 || k > highKey(home[drawn.division])) continue
        // Acoustic Bass uses the 32' and its fifth. No 64' oscillator.
        const borrowed =
          n === 1 ? [-12, -5] : [drawn.source ? Math.round(12 * Math.log2(source.feet / drawn.feet)) : 0]
        for (const delta of borrowed) {
          for (let r = 0; r < (source.intervals.length || 1); r++) {
            const pipe = pipeAt(source, k + delta, r)
            if (pipe) voices.set(pipe.id, pipe)
          }
        }
      }
    }
  }
  return voices
}

export class Action {
  held = new Map<string, Key>()
  // One owner per pointer. A hand-opened valve shares the physical pipe
  // with both manuals and the score, even with its drawstop off.
  auditions = new Map<number, Pipe>()
  score: Key[] = []
  get keys() {
    return [...this.held.values(), ...this.score]
  }
  pipes = new Map<number, Pipe>()
  reg = registration()
  update(): Change {
    const next = resolve(this.reg, this.keys)
    for (const pipe of this.auditions.values()) next.set(pipe.id, pipe)
    const start = Array.from(next.values()).filter((p) => !this.pipes.has(p.id))
    const release = Array.from(this.pipes.keys()).filter((id) => !next.has(id))
    this.pipes = next
    return { start, release }
  }
  play(owner: string, key?: Key) {
    if (key) this.held.set(owner, key)
    else this.held.delete(owner)
    return this.update()
  }
  reset() {
    this.held.clear()
    this.auditions.clear()
    this.score = []
    return this.update()
  }
}

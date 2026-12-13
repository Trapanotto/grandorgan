import { registration, type Key, type Registration } from './action.ts'
import { toccata, movements, scorePage } from './toccata.ts'
import { franck, buxtehude, type Staff } from './editions.ts'
import type { Manual } from './spec.ts'
import type { Score } from '../sound/player.ts'

type Landmark = [bar: number, seconds: number]
type Cue = [bar: number, registration: Registration]

function recital(
  staves: Staff[],
  manuals: Manual[],
  ticksPerBar: number,
  tempo: Landmark[],
  cues: Cue[],
  lyrical: boolean,
  expression: Landmark[] = [],
) {
  // A smooth map of bar numbers to wall time. Cadences broaden without
  // quantising the ornamented melody or the independent foot part.
  function at(bar: number) {
    const i = tempo.findIndex((x) => x[0] >= bar)
    if (i === 0) return 0
    if (i < 0) return tempo.at(-1)![1]
    const [a, start] = tempo[i - 1],
      [b, end] = tempo[i]
    const t = (bar - a) / (b - a)
    const slope = (k: number) => (tempo[k][1] - tempo[k - 1][1]) / (tempo[k][0] - tempo[k - 1][0])
    const rate = slope(i)
    const before = i === 1 ? rate : (rate + slope(i - 1)) / 2
    const after = i === tempo.length - 1 ? rate : (rate + slope(i + 1)) / 2
    const breath = lyrical ? 0.021 * Math.sin(6 * Math.PI * bar) : 0.013 * Math.sin(8 * Math.PI * bar)
    return (
      start +
      t * (end - start) +
      (b - a) * t * (1 - t) * ((1 - t) * (before - rate) - t * (after - rate)) +
      breath
    )
  }
  const events: { at: number; key?: Key; down?: boolean; reg?: Registration }[] = cues.map(([bar, reg]) => ({
    at: Math.max(0, at(bar) - 0.018),
    reg,
  }))
  // Sample a smooth opening curve independently of the note attacks.
  // The wind box filter smooths the remaining motion at audio rate.
  for (let i = 1; i < expression.length; i++) {
    const [a, lo] = expression[i - 1],
      [b, hi] = expression[i]
    const steps = Math.ceil((at(b) - at(a)) * 8)
    for (let n = 1; n <= steps; n++) {
      const u = n / steps,
        t = at(a) + (at(b) - at(a)) * u
      const reg = cues.findLast(([bar]) => at(bar) - 0.018 <= t)![1]
      const Swell = lo + (hi - lo) * u * u * (3 - 2 * u)
      events.push({ at: t, reg: { ...reg, shutters: { ...reg.shutters, Swell } } })
    }
  }
  for (const [i, staff] of staves.entries()) {
    let last = -1
    for (const [start, length, midi] of staff) {
      const bar = 1 + start / ticksPerBar
      const through = bar + length / ticksPerBar
      const time = at(bar)
      const release = at(through)
      const key = { manual: manuals[i], midi }
      const final = through >= tempo.at(-1)![0] - 1e-4
      const lift = final
        ? 0
        : Math.min(lyrical ? 0.036 : 0.071, (release - time) * (i === 2 ? 0.12 : lyrical ? 0.036 : 0.115))
      const spread = last === start ? 0.006 : 0
      const lead = i === 2 ? -0.013 : i === 1 ? 0.009 : 0
      const onset = Math.max(0, time + lead + spread)
      last = start
      events.push({ at: onset, key, down: true }, { at: release - lift, key, down: false })
    }
  }
  const held = new Set<Key>(),
    score: Score = []
  let reg = cues[0][1]
  events.sort((a, b) => a.at - b.at)
  events.forEach(({ key, down, reg: next, at }, i) => {
    if (next) reg = next
    if (key) down ? held.add(key) : held.delete(key)
    if (events[i + 1]?.at !== at) score.push({ at, keys: [...held], reg })
  })
  return { score, at }
}

function franckColour(open: number, accompany: number[], bass: number[]) {
  const r = registration([...bass, ...accompany, 102, 103, 113])
  r.shutters.Swell = open
  return r
}
const prelude = recital(
  franck,
  ['Swell', 'Choir', 'Pedal'],
  9 * 192,
  [
    [1, 0],
    [5, 19.2],
    [7, 29.5],
    [11, 48.1],
    [13, 58.5],
    [14, 64.8],
    [20, 92.6],
    [26, 121.1],
    [32, 151.6],
    [38, 178.6],
    [42, 195.75],
    [44, 205.9],
    [48, 225.3],
    [49, 231.4],
    [50, 239.1],
    [50 + 2 / 3, 244.8],
  ],
  [
    [1, franckColour(0.59, [38], [11, 18])],
    [32, franckColour(0.81, [38, 57], [11, 18])],
    [39, franckColour(1, [38, 57], [11, 18, 20])],
    [43, franckColour(0.72, [38, 57], [11, 18])],
    [44, franckColour(0.5, [38], [11, 18])],
  ],
  true,
  [
    [1, 0.59],
    [8, 0.68],
    [12 + 5 / 9, 0.6],
    [13 + 1 / 9, 0.84],
    [13 + 5 / 9, 0.58],
    [14, 0.65],
    [15, 0.39],
    [16, 0.46],
    [16.8, 0.62],
    [17.9, 0.54],
    [18.8, 0.72],
    [20.78, 0.71],
    [21, 0.48],
    [24, 0.51],
    [24.8, 0.68],
    [26, 0.54],
    [26.8, 0.78],
    [28.33, 0.65],
    [30.33, 0.91],
    [31.4, 0.49],
    [32, 0.81],
    [32.8, 0.94],
    [33.35, 0.93],
    [33.8, 0.72],
    [34.1, 0.76],
    [34.82, 0.97],
    [35.36, 0.94],
    [35.85, 0.73],
    [36, 0.96],
    [39, 1],
    [42, 0.86],
    [43, 0.72],
    [44, 0.5],
    [47.3, 0.48],
    [47.56, 0.61],
    [48, 0.37],
    [50, 0.29],
  ],
)

// Upper pralls and lower mordents from the printed score, including
// the inner F in bar nine. Keep the notated end of each held note.
function embellish(staff: Staff, turns: [number, number, number][]): Staff {
  const result: Staff = []
  for (const [start, length, midi] of staff) {
    const turn = turns.find(([bar, pitch]) => start === (bar - 1) * 1536 && pitch === midi)
    if (!turn) {
      result.push([start, length, midi])
      continue
    }
    const grace = turn[2] > midi ? 34 : 44
    result.push(
      [start, grace, midi],
      [start + grace, grace, turn[2]],
      [start + grace * 2, length - grace * 2, midi],
    )
  }
  return result.sort((a, b) => a[0] - b[0])
}
const decorated = [
  embellish(buxtehude[0], [
    [3.25, 67, 69],
    [3.75, 69, 70],
    [4, 70, 69],
    [11.5, 72, 74],
    [15, 75, 74],
    [16.25, 77, 79],
  ]),
  embellish(buxtehude[1], [[9.25, 65, 67]]),
  buxtehude[2],
]
const chorale = recital(
  decorated,
  ['Solo', 'Great', 'Pedal'],
  4 * 384,
  [
    [1, 0],
    [3, 7.5],
    [5, 16.1],
    [6, 20.7],
    [9, 31.75],
    [12, 44.6],
    [14, 52.4],
    [17, 64.6],
    [20, 76.1],
    [23, 88.9],
    [24, 94.1],
    [25, 100.25],
  ],
  [
    [1, registration([11, 18, 77, 122, 127, 132])],
    [6, registration([11, 18, 75, 77, 122, 127, 132])],
    [9, registration([11, 18, 77, 122, 127, 132])],
    [14, registration([11, 18, 75, 77, 122, 127, 132])],
    [20, registration([9, 11, 18, 71, 77, 122, 127, 132])],
  ],
  false,
)

export interface Work {
  composer: string
  opus: string
  title: [string, string]
  manual: Manual
  score: Score
  chapters: Record<string, number>
  page: (seconds: number) => string | number
}
export const works: Work[] = [
  {
    composer: 'J. S. Bach',
    title: ['Toccata & Fugue', 'Toccata & Fuge'],
    opus: 'BWV 565',
    manual: 'Great',
    score: toccata,
    chapters: movements,
    page: scorePage,
  },
  {
    composer: 'César Franck',
    title: ['Prélude', 'Prélude'],
    opus: 'FWV 30',
    manual: 'Swell',
    score: prelude.score,
    chapters: {
      Andantino: 0,
      'A tempo': prelude.at(15),
      'Più forte': prelude.at(32),
      'Rall.': prelude.at(48),
    },
    page: (t) => 'franck' + (t >= prelude.at(38) ? 3 : t >= prelude.at(19) ? 2 : 1),
  },
  {
    composer: 'D. Buxtehude',
    title: ['Erhalt uns, Herr', 'Erhalt uns, Herr'],
    opus: 'BuxWV 185',
    manual: 'Solo',
    score: chorale.score,
    chapters: { I: 0, II: chorale.at(6), III: chorale.at(12), IV: chorale.at(20) },
    page: (t) => 'buxtehude' + (t >= chorale.at(12) ? 2 : 1),
  },
]
export const chapterAt = (work: Work, seconds: number) =>
  Object.keys(work.chapters).findLast((k) => work.chapters[k] <= seconds) ?? Object.keys(work.chapters)[0]

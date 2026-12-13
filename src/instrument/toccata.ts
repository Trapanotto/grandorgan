import { manual, pedal } from './bwv565.ts'
import { registration, type Key, type Registration } from './action.ts'

// Our performance, in quarter notes from the first attack and elapsed seconds.
// The printed Adagio / Prestissimo, fermatas and ornaments are absent from
// the MIDI timing. Anchor the phrasing here so the score stays editable.
// prettier-ignore
const timing = [
  // Let the three calls breathe, keeping the next answer in the tail.
  [0,0], [0.5,1.72], [0.625,2.28], [0.75,2.6], [0.875,2.92], [1,3.34], [1.25,4.53],
  [2,6.39], [2.5,7.81], [2.625,8.32], [2.75,8.7], [2.875,9.07], [3,9.49], [3.25,10.75],
  [4,13.14], [4.5,15.06], [4.625,15.55], [4.75,15.89], [4.875,16.23], [5,16.82], [5.25,19.35],
  [6,20.86], [7,22.95], [9,31.48], [9.25,32.75], [9.5,34.31], [10,37.42],
  // Let the echo reply promptly, with a lighter, faster run.
  [11.75,39.38], [12,39.72], [14,41.33], [16,42.86], [17.5,44.04], [17.75,44.47],
  [19.75,46.04], [20,46.35], [22,47.88], [24,49.32], [25.5,50.45], [25.75,50.92],
  [27.75,52.76], [28,53.17], [30,55.01], [34,58.43], [36,60.27], [37,61.4], [38,63.02],
  [39,64.67], [41,70.25], [41.125,70.91], [41.25,71.34], [42,72.48], [42.75,73.68],
  [43,74.48], [43.75,76.56], [44,77.62], [45,81.95],
  // Keep the repeated A articulate and leave space for the pedal entries.
  [45.75,83.92], [46,84.22], [48,86.03], [52,89.22], [56,92.28], [59,94.71], [60,95.9],
  [60.5,96.94], [62.5,99.02], [64,100.62], [64.5,101.39], [66.5,103.36], [68,105.08],
  [69,107.16], [70.5,108.6], [72,110.04], [73.5,112.15], [75.5,114.62],
  [76,115.45], [77.5,117.25], [79,119.32], [79.5,120.09], [80,121.17], [81,123.36],
  [82,125.11], [83.5,126.81], [84,127.64], [86,131.12],
  // Build through the triplets, broaden the pedal solo, suspend the dominant.
  [88,133.38], [92,137.12], [96,140.6], [100,143.79], [104,146.87], [105,147.79], [106,149.14],
  [107,150.51], [108,151.95], [109.5,153.91], [110,154.57], [110.75,157.04],
  [111,157.48], [112,158.98], [113.5,160.97], [113.75,161.67], [114,162.44],
  [114.5,163.88], [115,165.64], [115.5,168.27], [115.75,169.51],
  [116,171.48], [116.5,173.62], [116.75,174.69], [117,175.94], [118,180.2],
  // Fugue. Allow the final D to decay before the solitary upbeat.
  [118.25,184], [120,185.31], [126.25,189.55], [132,193.36],
  [140,198.71], [152,206.58], [160,212.09], [172,219.98], [180,225.36],
  [188,231.4], [192,234.43], [196,237.19], [204,242.65],
  [212,248], [220,253.49], [226,257.39], [232,261.94], [236,265.3],
  [244,270.66], [252,275.86], [260,281.17], [264,284.11],
  [272,289.25], [280,294.38], [288,300.02], [296,305.41], [304,310.5],
  [312,316.07], [320,321.94], [328,327.57], [336,333.3], [340,336.56],
  [344,339.62], [350,343.64], [358,349.01], [364,353.06], [368,355.85],
  [376,361.45], [384,367.01], [392,372.77], [400,378.11], [408,383.72],
  [416,388.87], [424,393.92], [432,398.94], [434,400.4], [436,402.32],
  // Pedal statement, stretto and cadential expansion.
  [440,405.19], [444,407.78], [452,413.07], [460,418.63], [468,423.71],
  [476,428.72], [480,431.74], [488,437.58], [492,440.78], [496,444.21],
  [500,447.66], [503,451.21], [504,453],
  // Shorter fermatas frame the Recitativo and Presto. Let the last
  // cadence broaden again, with just over seven seconds on the final D.
  [506,457.06], [506.125,457.57], [508,459.71], [510,461.73], [512,463.77],
  [514,465.96], [515.5,467.49], [516,468.56], [518,472.88], [519,474.6],
  [519.5,475.63], [520,476.82], [522,480.67], [523,481.62], [524,482.68],
  [525,484.24], [525.5,485.03], [526,486.3], [527.5,488.32], [528,489.69],
  [530,494.19], [530.125,494.72], [532,496.4], [534,497.88], [536,499.32],
  [538,500.83], [540,502.43], [542,503.85], [543,504.84], [543.5,506.03],
  [544,506.93], [546,509.52], [548,512.09], [550,514.71], [552,517.24],
  [554,519.71], [556,522.14], [558,524.68], [560,527.61],
  [561,529.78], [562,531.81], [563,533.97], [564,536.58], [565,538.77],
  [566,541.19], [567,544.48], [568,547.78], [572,555],
]

// Use the same clock for chapter jumps, registration, the page turns and the notes.
export const movements = {
  toccata: 0,
  fugue: seconds(118.25),
  recitative: seconds(506.125),
  presto: seconds(530.125),
  finale: seconds(560),
}
export type Movement = keyof typeof movements
export function movementAt(position: number): Movement {
  return (Object.keys(movements) as Movement[]).findLast((m) => position >= movements[m]) ?? 'toccata'
}

// First printed bar of each spread in Mutopia 1780. On the last turn
// leave page ten on the left, with the final page on the right.
const spreads = [
  [1, 1],
  [22, 3],
  [52, 5],
  [82, 7],
  [109, 9],
  [135, 10],
].map(([bar, page]) => ({
  at: seconds((bar - 1) * 4),
  page,
}))
export const scorePage = (position: number) => spreads.findLast((p) => position >= p.at)?.page ?? 1

function seconds(beat: number) {
  const i = timing.findIndex(([b]) => b >= beat)
  if (i === 0) return 0
  const [a, start] = timing[i - 1],
    [b, end] = timing[i]
  if (beat === b) return end
  if (beat >= 118.25 && beat <= 504) {
    // Hermite interpolation with harmonic-mean slopes. Keep a continuous
    // pulse over the fugue's phrases, with a slight weight on each beat.
    const slope = (j: number) => (timing[j][1] - timing[j - 1][1]) / (timing[j][0] - timing[j - 1][0])
    const u = (beat - a) / (b - a)
    const rate = slope(i)
    const incoming = a <= 118.25 ? rate : 2 / (1 / rate + 1 / slope(i - 1))
    const outgoing = b >= 504 ? rate : 2 / (1 / rate + 1 / slope(i + 1))
    return (
      start +
      (end - start) * u +
      u * (1 - u) * (b - a) * ((1 - u) * (incoming - rate) - u * (outgoing - rate)) +
      0.011 * Math.sin(Math.PI * (beat % 1))
    )
  }
  const phase = beat % 0.5
  // Lean on the first of each group, then move off it. Exact downbeats
  // preserve alignment between the two hands and the pedal.
  const running = (beat >= 12 && beat < 38) || (beat >= 46 && beat < 60) || (beat >= 86 && beat < 106)
  const rubato = running ? 0.016 * Math.sin(phase * Math.PI * 2) : 0
  return start + ((end - start) * (beat - a)) / (b - a) + rubato
}

// Hall-specific combinations. Use coupled Swell pipes for the echoes so
// the shutters shape both brightness and volume without moving the master.
const bass = [7, 9, 16, 20, 27]
const chorus = [66, 69, 71, 79, 80, 84, 86]
function colour(great: number[], swell: number[], opening: number, deep = false) {
  const reg = registration(
    [...bass, ...(deep ? [2, 6, 26] : []), 37, 40, ...great, ...swell, 122, 135],
    ['Swell-Great', ...(deep ? ['Great-Pedal'] : [])],
  )
  reg.shutters.Swell = opening
  return reg
}
const reply = colour([77], [98, 102, 104, 108], 0.68)
const solo = colour([71, 79], [98, 104, 108], 0.78)
const call = colour(chorus, [98, 104, 108, 117], 0.72)
const full = colour([...chorus, 93], [96, 98, 104, 108, 117], 0.97, true)
const fanfare = colour([...chorus, 91, 93], [96, 98, 104, 108, 110, 117], 1, true)
// Keep the bass line lucid through the pedal entries. The 32' foundation
// and massed reeds return for the cadences, away from the moving bass.
const subject = registration([9, 11, 16, 37, 40, 71, 77, 80, 98, 104, 122])
const answer = registration([...subject.stops, 84], ['Swell-Great'])
answer.shutters.Swell = 0.56
const exposition = registration([7, 9, 16, 20, 37, 40, 69, 71, 79, 84, 98, 104, 108, 122], ['Swell-Great'])
const flute = registration([11, 18, 37, 77, 102, 106, 122], ['Swell-Great'])
flute.shutters.Swell = 0.54
const bassSolo = registration([8, 16, 20, 27, 37, 40, 71, 79, 84, 98, 104, 108, 122], ['Swell-Great'])
// Changes happen at breaths or on the arrival of a new voice.
const cues: [number, Registration][] = [
  [0, call],
  [2, colour(chorus, [98, 104, 108, 117], 0.88)],
  [4, full],
  [11.75, call],
  [19.75, reply],
  [27.75, solo],
  [34, call],
  [38, full],
  [41, solo],
  [44, full],
  [45.75, reply],
  [60, solo],
  [62.5, call],
  [64.5, reply],
  [66.5, full],
  [69, solo],
  [73.5, call],
  [75.5, reply],
  [77.5, call],
  [80, full],
  [81, solo],
  [82, reply],
  [84, full],
  [86, reply],
  [92, colour([77], [98, 102, 104, 108], 0.9)],
  [96, solo],
  [100, colour([71, 79], [98, 104, 108, 110], 0.92)],
  [104, call],
  [106, full],
  [114, fanfare],
  [118.25, subject],
  [126.25, answer],
  [136, exposition],
  [156, answer],
  [168, subject],
  [188, reply],
  [196, answer],
  [204, bassSolo],
  [212, exposition],
  [224, answer],
  [236, flute],
  [264, subject],
  [270, answer],
  [282, exposition],
  [290, subject],
  [308, answer],
  [320, reply],
  [332, solo],
  [340, bassSolo],
  [350, exposition],
  [368, call],
  [384, exposition],
  [388, answer],
  [400, exposition],
  [418, call],
  [436, bassSolo],
  [444, exposition],
  [456, answer],
  [468, exposition],
  [480, call],
  [492, full],
  [500, call],
  [504, fanfare],
  [506.125, reply],
  [510, solo],
  [514, exposition],
  [516, full],
  [522, bassSolo],
  [525, call],
  [526, full],
  [530.125, reply],
  [536, solo],
  [542, exposition],
  [543, call],
  [544, full],
  [560, fanfare],
]
const changes = cues.map(([beat, reg]) => ({ at: seconds(beat), reg }))

function perform() {
  const notes: { start: number; end: number; key: Key }[] = []
  for (const staff of [manual, pedal]) {
    staff.forEach((bar, index) => {
      for (const [tick, length, ...pitches] of bar) {
        const beat = index * 4 + tick / 48
        const finish = beat + length / 48
        const onset = seconds(beat)
        const end = seconds(finish)
        for (const midi of pitches) {
          const key: Key = { manual: staff === manual ? 'Great' : 'Pedal', midi }
          let start = onset
          // Restore the three trill signs in the printed edition. Alternate
          // the valves, accelerating gently into the body of each trill.
          if (
            (beat === 43 && midi === 65) ||
            (beat === 344 && midi === 67) ||
            (beat === 350 && midi === 79)
          ) {
            // Keep each ornament complete as its surrounding phrase accelerates.
            const count = beat === 43 ? 21 : beat === 344 ? 41 : 53
            const pulse = (n: number) =>
              start + (end - start) * (n / count + 0.023 * Math.sin((Math.PI * 2 * n) / count))
            for (let j = 0; j < count; j++) {
              notes.push({
                start: pulse(j),
                end: pulse(j + 1) - 0.019,
                key: { ...key, midi: midi + (j % 2) * 2 },
              })
            }
            continue
          }
          if (beat === 0 || beat === 2 || beat === 4) {
            // Lower neighbour in both hands, a little broader in the bass.
            const turn = 0.14 + beat * 0.009
            notes.push(
              { start, end: start + turn - 0.009, key },
              { start: start + turn, end: start + 2 * turn - 0.01, key: { ...key, midi: midi - 2 } },
            )
            start += 2 * turn
          }
          // Roll up the six notes in the first half of the diminished chord.
          if (beat === 7) start += (end - onset) * [0, 0.125, 0.22, 0.31, 0.41, 0.51][(midi - 49) / 3]
          if (beat === 39) start += 0.078 * ((midi - 49) / 3)
          if (((beat >= 106 && beat < 118) || beat >= 504) && pitches.length > 1)
            start += 0.0015 * (midi - pitches[0])
          const fugue = beat >= 118.25 && beat < 504
          const detached =
            (beat >= 46 && beat < 60 && midi === 69) ||
            (beat >= 110.75 && beat < 113.75) ||
            (fugue && length <= 12 && tick % 24 === 12) ||
            (beat >= 544 && beat < 560 && length === 24)
          const lift =
            finish === 118 || finish === 572
              ? 0
              : Math.min(detached ? 0.12 : 0.067, (end - start) * (detached ? 0.29 : fugue ? 0.16 : 0.105))
          notes.push({ start, end: end - lift, key })
        }
      }
    })
  }
  // On the shared Great keyboard, release a repeated pitch before the
  // other hand strikes it again, even across overlapping printed voices.
  const previous = new Map<string, (typeof notes)[number]>()
  for (const note of notes.sort((a, b) => a.start - b.start)) {
    const id = note.key.manual + note.key.midi
    const last = previous.get(id)
    if (last) last.end = Math.min(last.end, note.start - 0.018)
    previous.set(id, note)
  }
  return notes
}

// Compile absolute key states once. Seeking into a tied chord needs no
// playback of preceding notes and takes the same path as normal playback.
function compile() {
  const events = perform()
    .flatMap(({ start, end, key }) => [
      { at: start, down: true, key },
      { at: end, down: false, key },
    ])
    .sort((a, b) => a.at - b.at)
  const held = new Set<Key>()
  const frames: { at: number; keys: Key[]; reg: Registration }[] = []
  for (const [i, event] of events.entries()) {
    if (event.down) held.add(event.key)
    else held.delete(event.key)
    if (events[i + 1]?.at !== event.at) {
      const { reg } = changes.findLast((c) => c.at <= event.at)!
      frames.push({ at: event.at, keys: [...held], reg })
    }
  }
  return frames
}

export const toccata = compile()
export const duration = toccata.at(-1)!.at

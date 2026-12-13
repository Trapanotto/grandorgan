import { secondGreat, stop } from './spec.ts'
// Ordered from the top of each stop panel down. Bass jamb from the
// console photographs. Treble grouping reconstructed from the specification.
const stops = (highest: number, lowest: number) =>
  Array.from({ length: highest - lowest + 1 }, (_, i) => 'stop:' + (highest - i))
const link = (...names: string[]) => names.map((n) => 'link:' + n)
export const jambs = [
  {
    name: 'SWELL',
    actions: [...stops(120, 116), 'trem:Swell', ...stops(115, 96), ...link('Swell +', 'Solo-Swell')],
  },
  {
    name: 'SOLO',
    actions: [...stops(137, 134), 'trem:Solo', ...stops(133, 121), ...link('Solo off', 'Solo −', 'Solo +')],
  },
  {
    name: 'ORCHESTRAL',
    actions: ['trem:Orchestral', ...stops(63, 48), ...link('Orchestral off', 'Orchestral +', 'Orchestral −')],
  },
  {
    name: 'CHOIR UNENCLOSED',
    actions: [
      ...stops(47, 37),
      ...link('Solo-Choir', 'Swell-Choir', 'Reeds-Choir', 'Great II-Choir', 'Tubas-Choir', 'Bombard-Choir'),
    ],
  },

  {
    name: 'PEDAL REEDS',
    actions: [...stops(36, 23), ...link('Solo-Pedal', 'Swell-Pedal', 'Great-Pedal', 'Choir-Pedal')],
  },
  { name: 'PEDAL', actions: stops(22, 1) },
  {
    name: 'GREAT SECOND',
    actions: [
      ...stops(147, 138),
      ...link('Bombard +'),
      ...stops(95, 64).filter((x) => secondGreat.has(+x.slice(5))),
      ...link('Solo-Great', 'Swell-Great', 'Choir-Great'),
    ],
  },
  { name: 'GREAT FIRST', actions: stops(95, 64).filter((x) => !secondGreat.has(+x.slice(5))) },
]

export function engraving(id: string) {
  const [kind, value] = id.split(':')
  if (kind === 'trem') return ['TREMULANT']
  if (kind === 'link') {
    if (value.includes('-')) {
      const [from, to] = value.toUpperCase().split('-')
      return [from, 'TO ' + to]
    }
    return [value.endsWith('off') ? 'UNISON OFF' : value.endsWith('−') ? 'SUB OCTAVE' : 'OCTAVE']
  }
  const s = stop(+value)
  const lines = s.name.length > 10 ? s.name.toUpperCase().split(' ') : [s.name.toUpperCase()]
  if (s.intervals.length > 2) {
    for (let i = 0; i < s.intervals.length; i += 4) lines.push(s.intervals.slice(i, i + 4).join('.'))
  }
  if (s.pitch) lines.push(s.pitch)
  return lines
}

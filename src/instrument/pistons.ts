import { home, stop, type Manual, type Division } from './spec.ts'
import type { Registration } from './action.ts'

// Our starting combinations. A saved general supplies its own stops for
// each division separately, leaving the couplers and expression untouched.
export const combinations: Partial<Record<Division, number[][]>> = {
  Pedal: [
    [11],
    [10, 18],
    [9, 11],
    [8, 16],
    [8, 11, 16, 18],
    [7, 9, 16, 20],
    [7, 9, 15, 16, 20, 22],
    [6, 8, 11, 16, 27],
    [3, 6, 8, 16, 20, 22, 25, 33],
    [2, 6, 8, 9, 11, 16, 20, 22, 23, 25, 33, 35],
  ],
  Choir: [[39], [38, 41], [37, 38, 40], [38, 41, 42, 43, 44], [37, 38, 40, 43, 45, 46]],
  Orchestral: [[52], [51, 53], [57, 58], [48, 50, 51, 54], [48, 49, 50, 51, 54, 55]],
  Great: [
    [77],
    [76, 78],
    [69, 75, 79],
    [69, 71, 79, 80],
    [68, 69, 75, 79, 84],
    [66, 69, 71, 79, 80, 84, 86],
    [66, 69, 70, 72, 79, 80, 84, 86, 87],
    [66, 69, 70, 75, 79, 84, 86, 91],
    [66, 69, 70, 79, 80, 84, 86, 90, 91, 92],
    [64, 66, 69, 70, 72, 75, 79, 80, 84, 86, 88, 90, 91, 92, 94, 95],
  ],
  Swell: [
    [100],
    [100, 101],
    [98, 102, 104],
    [98, 102, 104, 108],
    [97, 98, 104, 108, 110],
    [98, 102, 104, 113],
    [96, 98, 104, 108, 112, 113],
    [98, 104, 108, 110, 117],
    [96, 98, 102, 104, 108, 110, 116, 117, 118],
    [96, 98, 102, 104, 108, 110, 111, 116, 117, 118, 119, 120],
  ],
  Solo: [[123], [123, 126], [124, 127], [122, 125, 128], [121, 122, 125, 127, 129, 134]],
}

export interface Piston {
  caption: string
  division: Division
  slot?: number
  fixed?: number[]
}
export function pistonRow(manual: Manual): Piston[] {
  const bank = (division: Division): Piston[] =>
    combinations[division]!.map((_, i) => ({
      division,
      caption: String(i + 1),
      slot: i + 1,
    }))
  const row = bank(manual)
  if (manual === 'Choir')
    row.push(
      ...bank('Orchestral'),
      { division: 'Orchestral', caption: 'Cl', fixed: [61] },
      { division: 'Orchestral', caption: 'H', fixed: [62] },
    )
  if (manual === 'Solo')
    row.push(
      { division: 'Solo', caption: 'C', fixed: [131] },
      { division: 'Solo', caption: 'H', fixed: [135] },
      ...[[139], [140], [138, 139, 140, 141, 142, 143, 144], [146], [145, 146, 147]].map((fixed, i) => ({
        division: 'Bombard' as const,
        caption: ['T', 'O', 'F', 'M', 'TT'][i],
        fixed,
      })),
    )
  if (manual !== 'Pedal') row.push({ division: manual, caption: '0' })
  return row
}

export function applyPiston(reg: Registration, piston: Piston, saved?: Registration): Registration {
  const { division, slot, fixed } = piston
  const otherStops = reg.stops.filter((n) => {
    const d = stop(n).division
    return slot || fixed ? d !== division : home[d] !== division
  })
  const selected =
    fixed ??
    (slot
      ? (saved?.stops.filter((n) => stop(n).division === division) ?? combinations[division]![slot - 1])
      : [])
  return { ...reg, stops: [...otherStops, ...selected] }
}

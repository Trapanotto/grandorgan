import { stop } from './spec.ts'
import { pipeAt } from './action.ts'
import { dimensions } from './dimensions.ts'

// Non-borrowed speaking ranks only. Include extensions and the tenor-C
// second ranks, so both interior views point at the same telemetry IDs.
export function rankPipes(number: number, rank: number) {
  const s = stop(number)
  const first = [7, 9, 25, 27].includes(number)
    ? 24
    : (number === 53 || number === 126) && rank === 1
      ? 48
      : 36
  const last = s.division === 'Pedal' ? (number === 25 ? 91 : [6, 8].includes(number) ? 79 : 67) : 96
  return Array.from({ length: last - first + 1 }, (_, i) => pipeAt(s, first + i, rank)!)
}
export function rackLayout(number: number, rank: number) {
  const row = rankPipes(number, rank).map((pipe) => ({ pipe, ...dimensions(pipe) }))
  const width = row.reduce((sum, v) => sum + v.diameter + 0.031, 0)
  let edge = -width / 2
  const positions = row.map((v) => {
    const step = v.diameter + 0.031
    const x = edge + step / 2
    edge += step
    return { ...v, x, step }
  })
  return { positions, width }
}

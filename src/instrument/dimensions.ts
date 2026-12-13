import type { Pipe } from './action.ts'

// First-order resonating length and a 17th-halving diameter progression.
// No individual as-built scale sheets are available.
export function dimensions(p: Pipe) {
  const capped = ['stopped', 'quintaton', 'chimney'].includes(p.tone)
  const length = (343 / (p.hz * (capped ? 4 : 2))) * (p.tone === 'harmonic' ? 2 : 1)
  const factor = p.tone === 'wood' ? 1.45 : capped ? 1.14 : ['string', 'viol'].includes(p.tone) ? 0.65 : 1
  const diameter = 0.1555 * (65.4064 / p.hz) ** 0.75 * factor
  return { length, diameter, capped }
}

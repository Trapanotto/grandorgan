import { consoleViews, hallViews, type View } from '../view/positions.ts'
import { transfers, type Registration } from '../instrument/action.ts'
import { home, type Manual, type Stop } from '../instrument/spec.ts'

export const destinations = [
  { name: 'console', views: ['player', 'bench', 'left', 'right', 'pedalboard', 'pedestal'] },
  { name: 'hall', views: hallViews },
  { name: 'explore', views: ['walk', 'inside', 'passage'] },
] as const satisfies readonly { name: string; views: readonly View[] }[]

export const allViews: readonly View[] = destinations.flatMap((group) => [...group.views])
export const adjacent = (view: View, step: number) => {
  const desk = consoleViews.some((v) => v === view) || view === 'bench'
  const list: readonly View[] = desk ? consoleViews : hallViews
  return list[(list.indexOf(view === 'bench' ? 'player' : view) + step + list.length) % list.length]
}
const shortcuts: Record<string, string> = {
  KeyV: 'views',
  KeyM: 'focus',
  KeyR: 'stops',
  Digit0: 'console',
  KeyP: 'demo',
}
export function commandFor(code: string) {
  return shortcuts[code]
}

const simplify = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’]/g, '′').trim()
export function matchesStop(st: Stop, query: string, filter: string, manual: Manual, reg: Registration) {
  if (filter === 'manual') {
    if (
      home[st.division] !== manual &&
      !transfers.some((t) => t.target === manual && reg.links.includes(t.id) && t.accepts(st))
    )
      return false
  } else if (filter === 'drawn') {
    if (!reg.stops.includes(st.number)) return false
  } else if (filter !== 'all' && filter !== st.division) return false
  const term = simplify(query)
  if (!term) return true
  const parts = simplify(st.name + ' ' + st.division + ' ' + st.pitch).split(/\s+/)
  return term.split(/\s+/).every((word) => {
    if (/^#?\d+$/.test(word)) return st.number === Number(word.replace('#', ''))
    if (word.endsWith('′')) return word === st.pitch
    return parts.some((p) => p.includes(word))
  })
}

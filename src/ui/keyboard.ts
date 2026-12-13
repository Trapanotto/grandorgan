import { highKey, black, type Manual } from '../instrument/spec.ts'
import type { Key } from '../instrument/action.ts'

const letters = 'AWSEDFTGYHUJKOL'
export function note(midi: number) {
  return (
    ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][midi % 12] + (Math.floor(midi / 12) - 1)
  )
}
export function mapping(octave: number, manual: Manual) {
  const base = 12 * (octave + 1)
  const map = new Map<string, number>()
  for (let i = 0; i < letters.length; i++)
    if (i + base <= highKey(manual)) map.set('Key' + letters[i], base + i)
  return map
}
export function keyboard(manual: Manual, map: Map<string, number>, labels: boolean, qwertz: boolean) {
  const white = manual === 'Pedal' ? 19 : 36
  const byPitch = new Map(Array.from(map, ([k, v]) => [v, k === 'KeyY' && qwertz ? 'Z' : k.slice(-1)]))
  let html = '',
    index = 0
  for (let key = 36; key <= highKey(manual); key++) {
    const sharp = black(key)
    const w = sharp ? 0.6 : 1,
      x = ((index - (sharp ? 0.3 : 0)) * 100) / white
    const letter = labels ? byPitch.get(key) : ''
    html +=
      '<button data-note="' +
      key +
      '" title="' +
      note(key) +
      '" aria-label="' +
      note(key) +
      '" aria-pressed="false" class="' +
      (sharp ? 'sharp' : 'ivory') +
      '" style="width:' +
      (w * 100) / white +
      '%;left:' +
      x +
      '%">' +
      (letter ? '<b>' + letter + '</b>' : key % 12 === 0 ? '<small>' + note(key) + '</small>' : '') +
      '</button>'
    if (!sharp) index++
  }
  return html
}
export function bindPointer(element: HTMLElement, manual: Manual, play: (owner: string, key?: Key) => void) {
  const drag = new Set<number>()
  const change = (e: PointerEvent) => {
    const key = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-note]')
    play('mouse' + e.pointerId, key ? { manual, midi: Number(key.dataset.note) } : undefined)
  }
  element.onpointerdown = (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    element.setPointerCapture(e.pointerId)
    drag.add(e.pointerId)
    change(e)
  }
  element.onpointermove = (e) => {
    if (drag.has(e.pointerId)) change(e)
  }
  element.onpointerup =
    element.onlostpointercapture =
    element.onpointercancel =
      (e: PointerEvent) => {
        if (drag.delete(e.pointerId)) play('mouse' + e.pointerId)
      }
  element.onkeydown = (e) => {
    if (e.code !== 'Space' && e.code !== 'Enter') return
    e.preventDefault()
    const midi = Number((e.target as HTMLElement).dataset.note)
    if (midi) play('access' + e.code, { manual, midi })
  }
  return () => drag.clear()
}

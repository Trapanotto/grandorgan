import { consoleCentre, stageLevel } from './scale.ts'

export const hallViews = [
  'panorama',
  'front',
  'gallery',
  'stage',
  'facade',
  'crown',
  'audience',
  'dome',
] as const
export const initialView = 'player'
export const consoleViews = [initialView, 'right', 'pedestal', 'pedalboard', 'left'] as const
export type FirstPerson = 'player' | 'bench' | 'walk' | 'passage'
export type View = (typeof hallViews)[number] | (typeof consoleViews)[number] | 'inside' | FirstPerson
export const atDesk = (v: View) => v === 'bench' || consoleViews.some((x) => x === v)
export const firstPerson = (view: View): view is FirstPerson =>
  view === 'bench' || view === 'player' || view === 'walk' || view === 'passage'
export const benchEye = [0, stageLevel + 1.285, consoleCentre + 0.974] as const
export const benchPitch = (-18.6 * Math.PI) / 180

// Stand at the centre of the keyboard. On narrow displays widen the field
// to fit both jambs without moving the player backwards through the hall.
export const playerEye = [0, stageLevel + 1.56, consoleCentre + 1.02] as const
export const playerPitch = (-31.9 * Math.PI) / 180
export function playerField(aspect: number, zoom = 1) {
  const halfHeight = Math.max(Math.tan((24.2 * Math.PI) / 180), 0.99 / aspect)
  return Math.min(128, Math.max(15, (360 / Math.PI) * Math.atan(halfHeight / zoom)))
}
export const interior = (v: View) => v === 'inside' || v === 'passage'

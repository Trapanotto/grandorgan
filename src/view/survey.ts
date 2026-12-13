import type { XYZ } from './builder.ts'

// A central projection fitted against the 700 × 524 Pipedreams view.
// The eye and pitch are estimates. See docs/reconstruction.md.
export const referenceFrame = { width: 700, height: 524, focal: 430.3289 }
const z = 57.69276,
  y = 10.81623,
  pitch = -0.17567145
export const panorama: [XYZ, XYZ, number] = [
  [0, y, z],
  [0, y + Math.tan(pitch) * (z - 10), 10],
  (Math.atan(referenceFrame.height / (2 * referenceFrame.focal)) * 360) / Math.PI,
]
export function fitField(field: number, aspect: number, minAspect: number) {
  const ratio = Math.max(1, minAspect / aspect)
  return Math.min(128, (Math.atan(Math.tan((field * Math.PI) / 360) * ratio) * 360) / Math.PI)
}

import { stageLevel } from './scale.ts'

// Same staircase, aisles and boundaries used for modelling and walking.
export const stallsLevel = -1.64
export const stairStart = 16,
  stairEnd = 17.65,
  stairCount = 3
export const aisle = 5
export function walkHeight(z: number) {
  const t = Math.max(0, Math.min(1, (z - stairStart) / (stairEnd - stairStart)))
  const terraces = Math.max(0, Math.min(1, (z - 6) / 8.4))
  return stageLevel - 1.33 * terraces - 0.42 * t
}
export function canStand(x: number, z: number) {
  const a = Math.abs(x)
  if (z < 3.19 || z > 47.35) return false
  if (z < 5.5) {
    if (a > 1.2 || z < 4.52) return false
    if (a < 0.81 && z > 4.66 && z < 5.38) return false
  }
  if (z < 11.22) return a < 4.23
  if (z < 14.82) return a < 5
  if (z < 17.85) return a < 1.16
  if (z < 18.9) return a < 9
  if (z < 42.65) return Math.abs(a - aisle) < 0.63
  return a < 9 - 0.66 * (z - 42.65)
}

export function walkStep(x: number, z: number, yaw: number, forward: number, side: number, dt: number) {
  const speed = (2.15 * dt) / Math.max(1, Math.hypot(side, forward))
  const dx = speed * (side * Math.cos(yaw) - forward * Math.sin(yaw))
  const dz = speed * (-side * Math.sin(yaw) - forward * Math.cos(yaw))
  // Slide along a bench or row rather than crossing it on a diagonal.
  if (canStand(x + dx, z)) x += dx
  if (canStand(x, z + dz)) z += dz
  return { x, z, y: walkHeight(z) + 1.56 }
}
export function passageStep(x: number, z: number, yaw: number, forward: number, side: number, dt: number) {
  const speed = (1.4 * dt) / Math.max(1, Math.hypot(side, forward))
  const dx = speed * (side * Math.cos(yaw) - forward * Math.sin(yaw))
  const dz = speed * (-side * Math.sin(yaw) - forward * Math.cos(yaw))
  return { x: Math.max(-7.57, Math.min(7.57, x + dx)), z: Math.max(0.65, Math.min(1.72, z + dz)), y: 1.56 }
}

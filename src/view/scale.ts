// World units are metres. Original design envelope, not a modern survey.
// See docs/model.md for sources and which dimensions are interpolated.
export const foot = 0.3048
export const hall = { width: 185 * foot, length: 219 * foot }
export const organ = { width: 65 * foot, height: 70 * foot, depth: 40 * foot }
export const consoleWidth = 33.625 * 0.0254
export const deskScale = consoleWidth / (36 * 0.057)
export const deskOrigin = 3.46
export const jambOffset = 1.653
export const caseScale = { x: organ.width / 19.52, y: organ.height / 18.58 }
export const hallCentre = hall.length / 2 - 4
export const consoleCentre = 3.76
export const deskRise = 0.749 / deskScale - 1.25 + 0.22
export const stageLevel = 0.11

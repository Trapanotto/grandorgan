import type { Registration } from '../instrument/action.ts'

type Edit = { reg: Registration; preset: number; automatic: boolean }
// Range controls and 3D pedals supply a fresh token per drag. A pause
// during a gesture or two rapid edits on different boxes stay unambiguous.
export class RegistrationHistory {
  private stack: Edit[] = []
  private gesture?: object
  get length() {
    return this.stack.length
  }
  remember({ reg, preset, automatic }: Edit, gesture?: object) {
    if (gesture && gesture === this.gesture) return
    this.gesture = gesture
    this.stack.push({ reg: structuredClone(reg), preset, automatic })
    if (this.stack.length > 32) this.stack.shift()
  }
  finish() {
    this.gesture = undefined
  }
  pop() {
    this.finish()
    return this.stack.pop()
  }
}

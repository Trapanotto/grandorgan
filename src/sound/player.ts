import { Action, type Key, type Pipe, type Registration } from '../instrument/action.ts'
import type { Mix, Command } from './engine.ts'

export type Run = { id: number; from: number; piece?: number }
export type Playhead = { id: number; index: number; seconds: number }
export type Input =
  | {
      held: Map<string, Key>
      auditions?: Map<number, Pipe>
      reg: Registration
      mix: Mix
      run?: Run
      automatic?: boolean
    }
  | 'panic'
export type Score = { at: number; keys: Key[]; reg: Registration }[]

// The worklet owns the clock and resolves live and written notes together.
// A shared pipe stays open until both the player and the score let go.
export class Player {
  private action = new Action()
  private score: Score
  private origin = 0
  private automatic = false
  private mix!: Mix
  head?: Playhead
  private library: Score[]
  constructor(score: Score, library: Score[] = [score]) {
    this.library = library
    this.score = score
  }
  private update(seek = false): Command {
    if (this.automatic && this.head) this.action.reg = this.score[this.head.index].reg
    return { change: this.action.update(), control: this.action.reg, mix: this.mix, seek }
  }
  input(message: Input, now: number): Command {
    if (message === 'panic') {
      this.action.reset()
      this.head = undefined
      return 'panic'
    }
    this.action.held = message.held
    this.action.auditions = message.auditions ?? new Map()
    this.action.reg = message.reg
    this.automatic = !!message.automatic
    this.mix = message.mix
    const run = message.run
    if (!run) {
      this.head = undefined
      this.action.score = []
    } else if (this.head?.id !== run.id) {
      const seek = !!this.head && Math.abs(this.head.seconds - run.from) > 0.25
      this.score = this.library[run.piece ?? 0] ?? this.library[0]
      this.origin = now - run.from
      this.head = { id: run.id, index: -1, seconds: run.from }
      this.advance(run.from)
      return this.update(seek)
    }
    return this.update()
  }
  private advance(seconds: number) {
    const head = this.head
    if (!head) return false
    head.seconds = seconds
    const before = head.index
    while (head.index + 1 < this.score.length && this.score[head.index + 1].at <= head.seconds) head.index++
    if (before === head.index) return false
    this.action.score = this.score[head.index].keys
    return true
  }
  tick(now: number) {
    if (this.advance(now - this.origin)) return this.update()
  }
}

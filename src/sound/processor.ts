import { Engine } from './engine.ts'
import { Player, type Input, type Score } from './player.ts'
import type { Bank } from './voicing.ts'

declare const sampleRate: number
declare abstract class AudioWorkletProcessor {
  port: MessagePort
}
declare function registerProcessor(name: string, ctor: typeof Processor): void
class Processor extends AudioWorkletProcessor {
  engine: Engine
  frames = 0
  due: { at: number; command: Input }[] = []
  player: Player
  clock = 0
  constructor(options: { processorOptions: { bank: Bank; scores: Score[] } }) {
    super()
    this.engine = new Engine(sampleRate, options.processorOptions.bank)
    this.player = new Player(options.processorOptions.scores[0], options.processorOptions.scores)
    this.port.onmessage = (e) => {
      const { after, command, listener } = e.data
      if (listener) {
        this.engine.listen(listener)
        return
      }
      if (command === 'panic') this.due = []
      const at = Math.max(this.clock + after * sampleRate, this.due.at(-1)?.at ?? 0)
      this.due.push({ at, command })
    }
  }
  process(_inputs: unknown, outputs: Float32Array[][]) {
    const [left, right] = outputs[0]
    const now = this.clock / sampleRate
    while (this.due.length && this.due[0].at <= this.clock)
      this.engine.send(this.player.input(this.due.shift()!.command, now))
    const step = this.player.tick(now)
    if (step) this.engine.send(step)
    this.engine.render(left, right)
    this.clock += left.length
    this.frames += left.length
    if (this.frames >= sampleRate / 24) {
      this.frames = 0
      this.port.postMessage({ stats: this.engine.telemetry(), head: this.player.head })
    }
    return true
  }
}
registerProcessor('willis', Processor)

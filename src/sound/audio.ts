import processorURL from './processor.ts?worker&url'
import type { Telemetry } from './engine.ts'
import type { Input, Playhead } from './player.ts'
import { works } from '../instrument/concert.ts'
import { makeBank } from './voicing.ts'
import type { Listener } from './listener.ts'

export class Audio {
  context?: AudioContext
  node?: AudioWorkletNode
  pending: { time: number; command: Input }[] = []
  stats?: Telemetry
  failed = false
  concert = 440
  private listener?: Listener
  listen(listener: Listener) {
    const old = this.listener
    if (
      old &&
      Math.hypot(old.x - listener.x, old.y - listener.y, old.z - listener.z) < 0.08 &&
      Math.abs(old.yaw - listener.yaw) < 0.018
    )
      return
    this.listener = listener
    this.node?.port.postMessage({ listener })
  }
  onError = () => {}
  onProgress?: (head: Playhead) => void
  unlock() {
    if (this.context) {
      if (this.context.state !== 'running') void this.context.resume().catch(this.error)
      return
    }
    try {
      const context = (this.context = new AudioContext({ latencyHint: 'interactive' }))
      void context.resume().catch(this.error)
      void context.audioWorklet
        .addModule(processorURL)
        .then(() => {
          this.node = new AudioWorkletNode(context, 'willis', {
            numberOfInputs: 0,
            numberOfOutputs: 1,
            outputChannelCount: [2],
            processorOptions: { bank: makeBank(context.sampleRate), scores: works.map((w) => w.score) },
          })
          this.node.onprocessorerror = this.error
          this.node.port.onmessage = (e) => {
            this.stats = e.data.stats
            if (e.data.head) this.onProgress?.(e.data.head)
          }
          this.node.connect(context.destination)
          if (this.listener) this.node.port.postMessage({ listener: this.listener })
          const origin = this.pending[0]?.time ?? 0
          for (const { time, command } of this.pending) {
            this.node.port.postMessage({ after: (time - origin) / 1000, command })
          }
          this.pending = []
        })
        .catch(this.error)
    } catch (error) {
      this.error(error)
    }
  }
  private error = (reason: unknown) => {
    console.error('Organ audio failed', reason)
    this.failed = true
    this.onError()
  }
  send(command: Input) {
    if (command !== 'panic') this.concert = command.mix.concert
    if (this.node) this.node.port.postMessage({ after: 0, command })
    else if (this.context && !this.failed) {
      if (command === 'panic') this.pending = []
      else {
        // A pause, stop or seek during startup supersedes the pending performance.
        const last = this.pending.at(-1)?.command
        if (last && last !== 'panic' && last.run && last.run.id !== command.run?.id) this.pending = []
        this.pending.push({ time: performance.now(), command: structuredClone(command) })
      }
    }
  }
}

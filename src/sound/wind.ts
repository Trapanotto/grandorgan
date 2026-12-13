import { divisions } from '../instrument/spec.ts'

// Normalized pressure and regulator flow. Reservoir compliance integrates
// flow imbalance. Spring feedback restores the set point with finite lag.
class Reservoir {
  pressure = 1
  supply = 0
  advance(dt: number, demand: number, upstream: number, compliance = 1) {
    // Excess pressure can bleed back through the regulator on release.
    const requested = (upstream - this.pressure) * 16
    this.supply += (requested - this.supply) * (1 - Math.exp(-dt / (0.066 * compliance)))
    this.pressure = Math.max(
      0.48,
      Math.min(1.06, this.pressure + (dt / compliance) * (this.supply - demand * Math.sqrt(this.pressure))),
    )
  }
}
export class Wind {
  trunk = new Reservoir()
  chests = divisions.map(() => new Reservoir())
  load = new Float64Array(divisions.length)
  modulation = new Float64Array(divisions.length)
  pressure = new Float64Array(divisions.length).fill(1)
  private compliance = [1.29, 0.82, 0.71, 1.07, 0.96, 0.87, 1.12]
  private capacity = [68, 32, 37, 52, 44, 39, 57]
  time = 0
  advance(dt: number, trem: ReadonlySet<string>) {
    this.time += dt
    let total = 0
    for (const value of this.load) total += value
    this.trunk.advance(dt, (1.2 * total) / (180 + total), 1)
    for (let i = 0; i < this.chests.length; i++) {
      const demand = (1.45 * this.load[i]) / (this.capacity[i] + this.load[i])
      this.chests[i].advance(dt, demand, this.trunk.pressure, this.compliance[i])
      this.modulation[i] += (Number(trem.has(divisions[i])) - this.modulation[i]) * (1 - Math.exp(-dt * 14))
      this.pressure[i] =
        this.chests[i].pressure * (1 + 0.082 * this.modulation[i] * Math.sin(this.time * (29 + i * 0.56)))
    }
    this.load.fill(0)
  }
}

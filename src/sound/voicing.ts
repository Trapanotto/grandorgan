// Relative partial pressures. Pitch bands limit the spectrum before playback.
// Reeds add a stationary resonator peak, so the emphasis changes with the note.
interface Colour {
  spectrum: number[]
  rise: number
  resonance?: number
}
export const colours: Record<string, Colour> = {
  principal: { spectrum: [1, 0.56, 0.32, 0.16, 0.094, 0.064, 0.034, 0.026], rise: 0.029 },
  broad: { spectrum: [1, 0.65, 0.43, 0.27, 0.17, 0.098, 0.07], rise: 0.035 },
  wood: { spectrum: [1, 0.43, 0.25, 0.092, 0.06, 0.037], rise: 0.052 },
  geigen: { spectrum: [0.85, 0.8, 0.5, 0.41, 0.29, 0.19, 0.15, 0.12, 0.1], rise: 0.038 },
  chorus: { spectrum: [1, 0.47, 0.22, 0.087, 0.05], rise: 0.019 },
  string: {
    spectrum: [0.79, 0.65, 0.54, 0.44, 0.31, 0.25, 0.19, 0.16, 0.14, 0.121, 0.085, 0.08],
    rise: 0.047,
  },
  viol: {
    spectrum: [0.5, 0.86, 0.63, 0.6, 0.43, 0.38, 0.32, 0.19, 0.22, 0.17, 0.15, 0.14, 0.12],
    rise: 0.055,
  },
  dulciana: { spectrum: [1, 0.37, 0.18, 0.105, 0.055], rise: 0.043 },
  gemshorn: { spectrum: [1, 0.31, 0.23, 0.063, 0.05], rise: 0.032 },
  flute: { spectrum: [1, 0.18, 0.11, 0.041, 0.024, 0.013], rise: 0.036 },
  harmonic: { spectrum: [1, 0.26, 0.065, 0.027, 0.009], rise: 0.027 },
  stopped: { spectrum: [1, 0.015, 0.34, 0.011, 0.087, 0.005, 0.042, 0.002, 0.012], rise: 0.04 },
  chimney: { spectrum: [1, 0.11, 0.24, 0.04, 0.13, 0.027, 0.015], rise: 0.038 },
  quintaton: { spectrum: [1, 0.03, 0.78, 0.01, 0.14, 0.01, 0.044], rise: 0.041 },
  trumpet: { spectrum: [1, 0.82, 0.65, 0.52, 0.48, 0.44, 0.32, 0.27], rise: 0.016, resonance: 1240 },
  tromba: { spectrum: [1, 0.81, 0.61, 0.58, 0.44, 0.28, 0.26, 0.23], rise: 0.017, resonance: 760 },
  brass: { spectrum: [0.94, 0.91, 0.74, 0.65, 0.55, 0.51, 0.43, 0.36], rise: 0.013, resonance: 2100 },
  tuba: { spectrum: [1, 0.88, 0.61, 0.42, 0.35, 0.31, 0.25, 0.22], rise: 0.019, resonance: 580 },
  trombone: { spectrum: [1, 0.78, 0.81, 0.5, 0.41, 0.32, 0.24, 0.2], rise: 0.02, resonance: 680 },
  clarinet: {
    spectrum: [1, 0.046, 0.74, 0.095, 0.45, 0.064, 0.31, 0.04, 0.17, 0.035, 0.13],
    rise: 0.018,
    resonance: 990,
  },
  oboe: { spectrum: [0.49, 0.66, 0.78, 0.72, 0.49, 0.39, 0.34, 0.26], rise: 0.019, resonance: 1380 },
  vox: { spectrum: [0.44, 0.75, 0.54, 0.26, 0.33, 0.4, 0.26, 0.25, 0.14], rise: 0.026, resonance: 540 },
  englishHorn: { spectrum: [0.64, 0.91, 0.72, 0.58, 0.42, 0.28, 0.24, 0.17], rise: 0.021, resonance: 935 },
  bassoon: { spectrum: [0.59, 0.83, 0.75, 0.51, 0.44, 0.32, 0.19, 0.13], rise: 0.025, resonance: 480 },
  horn: { spectrum: [1, 0.6, 0.42, 0.23, 0.17, 0.061, 0.025], rise: 0.031, resonance: 390 },
}
export const period = 1024
export const band = (hz: number) => Math.max(0, Math.ceil(3 * Math.log2(hz / 16)))
export type Bank = Record<string, Float32Array[]>
export function makeBank(rate: number): Bank {
  const waveforms: Bank = {}
  const harmonics = Array.from({ length: 64 }, (_, k) =>
    Float32Array.from({ length: period }, (_, i) =>
      Math.sin((2 * Math.PI * i * (k + 1)) / period + 0.83 * Math.sin(k * 1.31)),
    ),
  )
  for (const [name, { spectrum, resonance }] of Object.entries(colours)) {
    waveforms[name] = Array.from({ length: 30 }, (_, b) => {
      const max = 16 * 2 ** (b / 3)
      const wave = new Float32Array(period + 1)
      let energy = 0
      for (let n = 1; n <= 64; n++) {
        const f = n * max
        if (f > Math.min(14500, rate * 0.46)) break
        let amp = spectrum[n - 1] ?? spectrum.at(-1)! * (spectrum.length / n) ** (resonance ? 1.38 : 2.8)
        if (resonance) amp *= 1 + 2.2 * Math.exp(-2.8 * Math.log2((f * 0.89) / resonance) ** 2)
        amp /= 1 + (f / (resonance ? 8100 : 5900)) ** 2
        energy += amp * amp
        const h = harmonics[n - 1]
        for (let i = 0; i < period; i++) wave[i] += amp * h[i]
      }
      const scale = 1 / Math.sqrt(energy || 1)
      for (let i = 0; i < period; i++) wave[i] *= scale
      wave[period] = wave[0]
      return wave
    })
  }
  return waveforms
}

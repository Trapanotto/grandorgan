// Stop numbers, ranks and transfers from Mander's 2004 specification.
// Pitch is in feet. Mixtures carry interval numbers instead, referenced
// to 8' on the manuals and (by convention here) 16' on the pedal.
export const divisions = ['Pedal', 'Choir', 'Orchestral', 'Great', 'Swell', 'Solo', 'Bombard'] as const
export type Division = (typeof divisions)[number]
export const manuals = ['Choir', 'Great', 'Swell', 'Solo', 'Pedal'] as const
export type Manual = (typeof manuals)[number]
export const home: Record<Division, Manual> = {
  Pedal: 'Pedal',
  Choir: 'Choir',
  Orchestral: 'Choir',
  Great: 'Great',
  Swell: 'Swell',
  Solo: 'Solo',
  Bombard: 'Solo',
}
export const highKey = (m: Manual) => (m === 'Pedal' ? 67 : 96)
export const black = (k: number) => [1, 3, 6, 8, 10].includes(k % 12)
export const boxes = ['Orchestral', 'Swell', 'Solo'] as const
export type Box = (typeof boxes)[number]

type Row = [name: string, feet: number | number[], tone: string, strength: number, source?: number]
export interface Stop {
  number: number
  name: string
  division: Division
  feet: number
  intervals: number[]
  tone: string
  strength: number
  source: number
  pitch: string
}
export const stops: Stop[] = []
const fractions: Record<number, string> = {
  [64 / 3]: '21⅓',
  [32 / 3]: '10⅔',
  [16 / 3]: '5⅓',
  [8 / 3]: '2⅔',
  [8 / 5]: '1⅗',
}
function section(division: Division, start: number, rows: Row[]) {
  if (start !== stops.length + 1) throw Error('Stop numbering at ' + division)
  for (const [name, size, tone, strength, source = 0] of rows) {
    const intervals = Array.isArray(size) ? size : []
    const feet = typeof size === 'number' ? size : division === 'Pedal' ? 16 : 8
    const pitch = intervals.length
      ? ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][intervals.length]
      : feet
        ? (fractions[feet] ?? feet) + '′'
        : ''
    stops.push({ number: stops.length + 1, name, division, feet, intervals, tone, strength, source, pitch })
  }
}
section('Pedal', 1, [
  ['Acoustic Bass', 64, 'wood', 1, 7],
  ['Double Open Wood', 32, 'wood', 1, 7],
  ['Double Open Diapason', 32, 'principal', 1, 9],
  ['Contra Violone', 32, 'string', 1, 64],
  ['Double Quint', 64 / 3, 'principal', 1, 9],
  ['Open Wood I', 16, 'wood', 1.45],
  ['Open Wood II', 16, 'wood', 1.1],
  ['Open Diapason I', 16, 'principal', 1.3],
  ['Open Diapason II', 16, 'principal', 1],
  ['Violone', 16, 'string', 0.92],
  ['Sub Bass', 16, 'stopped', 0.84],
  ['Salicional', 16, 'string', 0.56],
  ['Viole', 16, 'string', 1, 48],
  ['Quint', 32 / 3, 'principal', 0.7],
  ['Octave Wood', 8, 'wood', 1, 6],
  ['Principal', 8, 'principal', 1, 8],
  ['Violoncello', 8, 'string', 0.86],
  ['Flute', 8, 'flute', 0.72],
  ['Octave Quint', 16 / 3, 'principal', 0.6],
  ['Super Octave', 4, 'principal', 0.84],
  ['Harmonics', [10, 12, 15, 17, 19, 21, 22], 'chorus', 0.87],
  ['Mixture', [15, 19, 22, 26, 29], 'chorus', 0.82],
  ['Double Ophicleide', 32, 'tuba', 1, 25],
  ['Double Trombone', 32, 'trombone', 1, 27],
  ['Ophicleide', 16, 'tuba', 1.95],
  ['Bombard', 16, 'trombone', 1.6],
  ['Trombone', 16, 'trombone', 1.24],
  ['Fagotto', 16, 'bassoon', 0.88],
  ['Trumpet', 16, 'trumpet', 1, 116],
  ['Clarinet', 16, 'clarinet', 1, 60],
  ['Bassoon', 16, 'bassoon', 1, 130],
  ['Quint Trombone', 32 / 3, 'trombone', 0.96],
  ['Posaune', 8, 'tuba', 1, 25],
  ['Clarion', 4, 'trumpet', 1.1],
  ['Octave Posaune', 4, 'tuba', 1, 25],
  ['Bass Drum', 0, 'drum', 1.45],
])
section('Choir', 37, [
  ['Open Diapason', 8, 'principal', 0.82],
  ['Lieblich Gedackt', 8, 'stopped', 0.52],
  ['Dulciana', 8, 'dulciana', 0.32],
  ['Gemshorn', 4, 'gemshorn', 0.72],
  ['Lieblich Flute', 4, 'stopped', 0.5],
  ['Nazard', 8 / 3, 'flute', 0.46],
  ['Flageolet', 2, 'flute', 0.55],
  ['Tierce', 8 / 5, 'flute', 0.41],
  ['Mixture', [15, 19, 22], 'chorus', 0.63],
  ['Trumpet', 8, 'trumpet', 1.05],
  ['Clarion', 4, 'trumpet', 0.94],
])
section('Orchestral', 48, [
  ['Contra Viole', 16, 'string', 0.75],
  ['Violoncello', 8, 'string', 0.78],
  ['Viole d’Orchestre I', 8, 'viol', 0.78],
  ['Viole d’Orchestre II', 8, 'viol', 0.64],
  ['Viole Sourdine', 8, 'string', 0.38],
  ['Violes Celestes', [1, 1], 'viol', 0.62],
  ['Viole Octaviante', 4, 'viol', 0.6],
  ['Cornet de Violes', [12, 15, 17, 19, 22], 'viol', 0.68],
  ['Quintaton', 16, 'quintaton', 0.68],
  ['Harmonic Flute', 8, 'harmonic', 0.86],
  ['Concert Flute', 4, 'flute', 0.62],
  ['Harmonic Piccolo', 2, 'harmonic', 0.57],
  ['Double Clarinet', 16, 'clarinet', 0.91],
  ['Clarinet', 8, 'clarinet', 0.86],
  ['Orchestral Hautboy', 8, 'oboe', 0.79],
  ['Cor Anglais', 8, 'englishHorn', 0.74],
])
section('Great', 64, [
  ['Contra Violone', 32, 'string', 1.08],
  ['Contra Gamba', 16, 'string', 0.86],
  ['Double Open Diapason', 16, 'principal', 1.17],
  ['Double Claribel Flute', 16, 'flute', 0.98],
  ['Bourdon', 16, 'stopped', 0.82],
  ['Open Diapason I', 8, 'broad', 1.18],
  ['Open Diapason II', 8, 'broad', 1.03],
  ['Open Diapason III', 8, 'principal', 0.94],
  ['Open Diapason IV', 8, 'principal', 0.82],
  ['Open Diapason V', 8, 'principal', 0.7],
  ['Geigen', 8, 'geigen', 0.84],
  ['Hohl Flute', 8, 'flute', 0.85],
  ['Viola da Gamba', 8, 'string', 0.79],
  ['Rohr Flute', 8, 'chimney', 0.65],
  ['Quint', 16 / 3, 'principal', 0.68],
  ['Octave', 4, 'principal', 0.96],
  ['Principal', 4, 'principal', 0.81],
  ['Viola', 4, 'string', 0.65],
  ['Harmonic Flute', 4, 'harmonic', 0.7],
  ['Octave Quint', 8 / 3, 'principal', 0.61],
  ['Super Octave', 2, 'principal', 0.76],
  ['Fifteenth', 2, 'principal', 0.65],
  ['Mixture', [8, 12, 15, 19, 22], 'chorus', 0.92],
  ['Harmonics', [10, 15, 17, 19, 21, 22], 'chorus', 0.86],
  ['Fourniture', [19, 22, 26, 29], 'chorus', 0.78],
  ['Cymbale', [19, 22, 26, 29, 31, 33, 36], 'chorus', 0.75],
  ['Contra Tromba', 16, 'tromba', 1.54],
  ['Tromba', 8, 'tromba', 1.5],
  ['Octave Tromba', 4, 'tromba', 1.31],
  ['Posaune', 8, 'trombone', 1.35],
  ['Harmonic Trumpet', 8, 'brass', 1.28],
  ['Harmonic Clarion', 4, 'brass', 1.16],
])
section('Swell', 96, [
  ['Double Open Diapason', 16, 'principal', 0.92],
  ['Bourdon', 16, 'stopped', 0.7],
  ['Open Diapason', 8, 'principal', 0.87],
  ['Viola da Gamba', 8, 'string', 0.73],
  ['Salicional', 8, 'string', 0.54],
  ['Vox Angelica', 8, 'string', 0.49],
  ['Flûte à Cheminée', 8, 'chimney', 0.59],
  ['Claribel Flute', 8, 'flute', 0.79],
  ['Principal', 4, 'principal', 0.74],
  ['Viola', 4, 'string', 0.6],
  ['Harmonic Flute', 4, 'harmonic', 0.62],
  ['Octave Quint', 8 / 3, 'principal', 0.54],
  ['Super Octave', 2, 'principal', 0.61],
  ['Harmonic Piccolo', 2, 'harmonic', 0.51],
  ['Mixture', [8, 12, 15, 19, 22], 'chorus', 0.76],
  ['Fourniture', [15, 19, 22, 26, 29], 'chorus', 0.81],
  ['Contra Oboe', 16, 'oboe', 0.8],
  ['Oboe', 8, 'oboe', 0.76],
  ['Baryton', 16, 'vox', 0.71],
  ['Vox Humana', 8, 'vox', 0.62],
  ['Double Trumpet', 16, 'trumpet', 1.09],
  ['Trumpet', 8, 'trumpet', 1.16],
  ['Clarion', 4, 'trumpet', 1.04],
  ['Tuba', 8, 'tuba', 1.44],
  ['Tuba Clarion', 4, 'tuba', 1.26],
])
section('Solo', 121, [
  ['Contra Bass', 16, 'string', 0.9],
  ['Flûte à Pavillon', 8, 'harmonic', 0.96],
  ['Viole d’Amour', 8, 'string', 0.55],
  ['Doppel Flute', 8, 'stopped', 0.8],
  ['Harmonic Claribel Flute', 8, 'harmonic', 0.91],
  ['Unda Maris', [1, 1], 'flute', 0.64],
  ['Wald Flute', 4, 'flute', 0.58],
  ['Flauto Traverso', 4, 'harmonic', 0.77],
  ['Piccolo Traverso', 2, 'harmonic', 0.56],
  ['Double Bassoon', 16, 'bassoon', 0.9],
  ['Corno di Bassetto', 8, 'clarinet', 0.87],
  ['Hautboy', 8, 'oboe', 0.8],
  ['Bassoon', 8, 'bassoon', 0.85],
  ['Double Horn', 16, 'horn', 1.04],
  ['French Horn', 8, 'horn', 1.1],
  ['Carillons', 0, 'carillon', 0.74],
  ['Tubular Bells', 0, 'bells', 0.97],
])
section('Bombard', 138, [
  ['Bombardon', 16, 'trombone', 1.62],
  ['Tuba', 8, 'tuba', 1.56],
  ['Orchestral Trumpet', 8, 'brass', 1.42],
  ['Cornopean', 8, 'trumpet', 1.22],
  ['Quint Trumpet', 16 / 3, 'trumpet', 1],
  ['Orchestral Clarion', 4, 'brass', 1.25],
  ['Sesquialtera', [12, 15, 17, 19, 22], 'chorus', 0.92],
  ['Contra Tuba', 16, 'tuba', 1.85],
  ['Tuba Mirabilis', 8, 'tuba', 2.1],
  ['Tuba Clarion', 4, 'tuba', 1.73],
])
export const stop = (n: number) => stops[n - 1]
export const secondGreat = new Set([65, 68, 71, 73, 76, 77, 80, 81, 83, 85, 88])
export const stopTitle = (s: Stop) => (s.name + ' ' + s.pitch).trim()

// Built-in demo piece (public domain) as compact, proof-readable note data plus a small
// compiler into the demo player's score format
//   [{ t, dur, midi, manual } | { t, dur: 0, reg } | { t, dur: 0, piston }]   (seconds, sorted by t).
// ALL performance timing (tempo map, fermatas, ornaments, arpeggio) is baked into these events,
// so the player needs nothing beyond the score. Pure module (no DOM, no audio); validated in node tests.
//
// The piece is Bach's Toccata und Fuge d-Moll BWV 565, COMPLETE (143 bars) and NOTE-FAITHFUL:
// the voice strings below were GENERATED MECHANICALLY (not typed) from the Mutopia Project's
// LilyPond source (public domain); see the comment above BWV565 for source, licence and liberties.
//
// ---- note syntax (one string per bar, comments mark bar numbers) -----------
//   token   = pitch[+pitch…][:dur][suffix][ornament]   e.g.  d5:4  f#5:3  g4+b4+d5:8  r:6  a5:6{m:g5}
//   pitch   = letter [# | b] octave              c4 = middle C = MIDI 60; bb3 = B♭3, f#5 = F♯5
//   r       = rest
//   dur     = length in the piece's `unit` (fraction of a crotchet beat); omitted = previous
//             token's length in the same bar (the first token of a bar needs one)
//   suffix  = '  staccato (sounds half the value)      ~  tie into the next token with the same pitch
//             (a tie carries over bar lines; pitches of a chord without continuation simply end)
//   ornament (optional, written note keeps its value; realised by the compiler):
//             {m:PITCH}  mordent: main – PITCH – main, the first two `ornament.mordent` seconds each
//             {t:PITCH}  trill: PITCH/main alternating (starting on PITCH, ending on main) at about
//                        `ornament.trill` seconds per note over the whole (tied) note
// Every bar of every voice must add up to `meter` units (checked by checkPiece).
//
// ---- piece fields ----------------------------------------------------------
//   unit, meter            unit in crotchets; units per bar
//   bpm, tempo             crotchets per minute; tempo = { key: bpm | [bpmFrom, bpmTo] } where key is
//                          'bar' or 'bar:at' (at = offset in units). A number holds from there on; an
//                          array is a linear ritardando/accelerando up to the next tempo key.
//   marks                  optional [{ bar, at?, bpm, label }] — the base tempo of each passage. Every
//                          mark also acts as a tempo key (unless one exists there); every tempo key is
//                          read as a deviation from the mark it lies in (see options.freedom).
//   tempoMax               optional upper bound for tempo keys in checkPiece (default tempoRange[1])
//   holds                  optional { 'bar:at': seconds } — fermatas: that much time is inserted at the
//                          written position (notes sounding across or ending there are held longer,
//                          everything later moves on). Written values stay untouched.
//   breaths                optional { 'bar:at': seconds } — like holds, but notes ENDING there stop on
//                          time: the inserted time is silence for them (notes across are held)
//   entries                optional [{ at, breath?, first?, len? }] — fugue entries: a breath (s) at `at`
//                          and a hold of `first` s after the first `len` units (default 3) of the entry
//   agogic                 optional [{ from, to, every?, len?, depth }] — inside [from, to) the first
//                          `len` units (default 3) of every `every`-unit group (default 12, counted from
//                          `from`) are stretched by `depth` (fraction, e.g. 0.04 = 4 % of their length)
//   art, maxGap, minGap    optional defaults for the articulation: a note sounds `art` of its written
//                          length, the gap before its end clamped to [minGap, maxGap] s (defaults: voice
//                          art or 0.97, Infinity, 0.025)
//   articulation           optional [{ from, to, voice?, art?, maxGap?, minGap? }] per-range overrides by
//                          note onset (from inclusive, to exclusive; 'bar' | 'bar:at'); voice = 'pedal',
//                          'manuals' or a substring of a voice name; the LAST matching range wins
//   ornament               optional { mordent: s, trill: s } speeds for {m:…} / {t:…}
//   arpeggios              optional [{ bar, at, step }] — manual notes starting there are rolled
//                          upwards across all voices, `step` seconds apart (end times unchanged)
//   humanize               optional { jitter: s, spread: s, spreadMax?: s } — deterministic onset variance
//                          and a slight bottom-up roll of chords (≥ 3 notes); end times unchanged
//   expression             optional { ranges: [[fromBar, toBar]], depth } — generic tempo arch per
//                          silence-bounded phrase without explicit tempo keys (older pieces; may also
//                          carry the humanize fields jitter / spread)
//   sections               optional [{ title, bar, at? }]; compilePiece returns them with `time` (s)
//   tempoRange             [lo, hi] plausible main tempo (sanity check)
//   scale, accidentals     allowed pitch classes; accidentals = { pc: 'reason' } deliberate chromatics
//   form                   [{ from, to, reg? }] bars to play in order (repeats = listed twice)
//   registration           { stops, couplers, tremulants, swell: { pedalId: 0..1 } } at the start
//   changes                [{ bar, at?, on?, off?, swell?, piston?, ramp?: { id, from, to, bars } }]
//                          applied every time that bar is played; at = offset in units
//   voices                 [{ name, manual, from?, art?, melody?, manualFrom?: { 'bar' | 'bar:at': manual }, bars }]
// Unisons: when two voices meet on the same key of the same manual, the compiler plays the key
// once (same onset: one note to the later end; otherwise the held note is re-struck).
// Every sounding note lasts at least 40 ms.
//
// compilePiece(def, options?) -> { score, duration, sections, marks, timeAt(bar, at), timeAtPos(p),
//                                  positionAt(s) -> { p, bar, at }, options, unisons }
//   timeAt: written position -> s; timeAtPos: played position (units from the start) -> s;
//   positionAt: s -> played/written position (inside a fermata: its position) — used to continue at
//   the same musical place after re-compiling with other options.
//   options = { tempo: 0.5…1.3 (scales every tempo; holds / breaths shrink accordingly),
//               freedom: 0…1.5 (scales every tempo key's deviation from its mark, holds, breaths,
//                               entries, agogics and the arpeggio roll; 0 = metronomic per mark),
//               articulation: 0…2 (scales the articulation gaps; 0 = legato, 2 = clearly detached) }
//   Defaults 1 / 1 / 1 = the performance written in the data. The definition is never modified.

import { STOPS, COUPLERS, ACCESSORIES } from './stoplist.js';

export const MANUAL_RANGE = [[36, 96], [36, 96], [36, 96], [36, 96], [36, 67]];
const START = 0.5; // seconds of silence before the first note (registration is drawn first)
const PCS = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const NOTE_RE = /^([a-g])(#|b)?(\d)$/;
const NAMES_FLAT = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'];
const NAMES_SHARP = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];

/** 'c4' -> 60, 'bb3' -> 58, 'f#5' -> 78; NaN if invalid */
export function pitch(s) {
  const m = NOTE_RE.exec(s);
  if (!m) return NaN;
  return 12 * (+m[3] + 1) + PCS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
/** pitch-class number of a name like 'f#' / 'bb' */
const pcOf = (name) => { const m = /^([a-g])(#|b)?$/.exec(name); return m ? (PCS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12 : NaN; };
const nameOf = (midi, sharps = false) => `${(sharps ? NAMES_SHARP : NAMES_FLAT)[midi % 12]}${Math.floor(midi / 12) - 1}`;

const TOKEN_RE = /^([^:'~{]+)(?::(\d+(?:\.\d+)?))?(['~]*)(?:\{([mt]):([a-g][#b]?\d)\})?$/;
/** One bar string -> [{ pitches: [midi…] | null (rest), dur, stacc, tie, orn? }]; throws on syntax errors. */
export function parseBar(str) {
  const out = [];
  let last = null;
  for (const tok of String(str).trim().split(/\s+/).filter(Boolean)) {
    const m = TOKEN_RE.exec(tok);
    if (!m) throw new Error(`Token „${tok}“ unlesbar`);
    const dur = m[2] !== undefined ? +m[2] : last;
    if (!(dur > 0)) throw new Error(`Token „${tok}“ ohne Dauer`);
    last = dur;
    const rest = m[1] === 'r';
    const pitches = rest ? null : m[1].split('+').map(pitch);
    if (pitches && pitches.some((p) => !Number.isFinite(p))) throw new Error(`Tonhöhe in „${tok}“ unlesbar`);
    const t = { pitches, dur, stacc: m[3].includes("'"), tie: m[3].includes('~') };
    if (m[4]) {
      if (rest) throw new Error(`Verzierung auf Pause „${tok}“`);
      t.orn = { kind: m[4], aux: pitch(m[5]) };
    }
    out.push(t);
  }
  return out;
}

const rests = (n) => Array.from({ length: n }, () => 'r:48');

// ---------------------------------------------------------------------------
// Johann Sebastian Bach (1685–1750): Toccata und Fuge d-Moll BWV 565, complete, 4/4, 143 bars.
//   SOURCE (note-faithful): Mutopia Project, "Toccata and Fugue in D Minor", BWV 565, Mutopia ID
//   Mutopia-2011/09/11-1780 (LilyPond 2.14, typeset by "Anonymous" after the Bach-Gesellschaft
//   Ausgabe 1867), placed in the PUBLIC DOMAIN by the typesetter
//   (http://creativecommons.org/licenses/publicdomain):
//     https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1780
//     https://www.mutopiaproject.org/ftp/BachJS/BWV565/ToccataFugue/ToccataFugue.ly
//   The voices below are generated by a converter from that .ly file (LilyPond \relative, chords,
//   ties, \scaleDurations triplets, cross-staff voices, \unfoldRepeats …): every pitch and written
//   value is the source's; the node test compares them with the MIDI file Mutopia rendered from the
//   same source. Voices: RH/LH = the source's two voices per staff (a few bars need a second lane
//   for inner polyphony: names with "(b)"), pedal at written pitch.
//   LIBERTIES (performance only, the written notes are unchanged):
//   - interpretation (`marks`, `tempo`, `holds`, `breaths`, `entries`, `agogic`, `articulation`,
//     `changes`): a free, rhetorical reading shaped passage by passage (see the commented data in
//     BWV565) — Adagio ♩=40 with the opening calls after the first demo's proportions, Prestissimo
//     ♩≈88/92 in waves, Fuga ♩=76 with breathing entries, sequences pressing on and cadences
//     broadening, Recitativo ♩≈66, Adagissimo ♩≈38, Presto ♩≈70, Vivace ♩≈76, Molto adagio ♩≈32;
//     holds at the source's fermatas plus breaths at cadences, manual changes and before the fugue.
//   - ornaments realised: the six opening \prall signs as mordents a–g–a (as organists play them);
//     tr. bar 11 (f′–g′), trill spans bars 87–88 (g′–a♭′) and 88–90 (g′′–a♭′′), upper-note start.
//   - the arpeggio sign bar 2 (diminished chord c♯–e–g–b♭–c♯′–e′) rolled upwards.
//   - manuals: everything on the Great (II) except the traditional echoes on the Choir (I):
//     bars 6–7 (the repeat of the Prestissimo figure of bars 4–5, from the up-beat c♯ of bar 5) and
//     bars 64–65 in the fugue (the literal repeat of bars 62–63), and the long manual episode of the
//     fugue (73:24–84) on the Swell (III). Pedal on the Pedal (no change).
//   - unisons between voices on one manual are played once (see compiler); registration changes.
//   - the source spells "Adagio Vivave" (bar 136): read as Adagio – Vivace.
//   TWO INTERPRETATIONS (compilePiece option `interpretation`, default 'gemessen'):
//   - 'bisher': the hand-written reading described above (the data inside BWV565).
//   - 'gemessen': the Toccata (bars 1 – 30:24) timed after a real performance, see MEASURED_565;
//     Fugue and Coda keep the hand-written shape, carried over to that player's character
//     (TRANSFER_565: "übertragen, nicht gemessen").
// ---------------------------------------------------------------------------
// MEASURED TIMING of the Toccata (bars 1 – 30:24), interpretation 'gemessen'
//   RECORDING: Raphaële Garreau de Labarre (organ), live, 28 July 2013, Église Saint-Maximin,
//   Thionville; recorded and published by Wikimedia Commons user "Fredamas", licence CC BY-SA 4.0
//   (https://creativecommons.org/licenses/by-sa/4.0/):
//     https://commons.wikimedia.org/wiki/File:Rapha%C3%ABle_Garreau_de_Labarre_-_Bach_Toccata_en_r%C3%A9_mineur_-_28-07-2013.oga
//   The timing data below is derived from that recording and is shared under the same licence
//   (CC BY-SA 4.0), credited to the performer and the recordist.
//   METHOD (analysis 17 Nov 2026): 81 landmarks (`landmarks`: onsets of call notes, runs, chords,
//   pedal entries and releases into rests) read BY EYE from a log-frequency spectrogram and the
//   level curve of the recording, accuracy about ±0.1 s (±0.15 s in dense passages). Between
//   them, chroma/onset DTW alignment plus pitch-informed onset snapping, forced through the
//   landmarks; where the automatic alignment disagreed with a neighbouring landmark by more than
//   0.25 s, the stretch is interpolated smoothly instead (no data taken from it). Result: one tempo
//   key per measured anchor (constant tempo between anchors; neighbouring segments within 2.5 %
//   merged), segments slower than 12 bpm as tempo 12 + hold. `marks` = mean measured tempo of each
//   passage, so "Freiheit" 0 % plays every passage metronomically at its measured mean tempo,
//   100 % as measured, 150 % exaggerated. Articulation, ornaments, arpeggio and registration are
//   the hand-written ones (note lengths cannot be measured reliably through the church's reverb).
//   Toccata ≈ 147 s (first note → release of the final chord); the hand-written reading: 122 s.
const MEASURED_565 = {
  end: '30:24',
  marks: [
    { bar: 1, bpm: 31, label: 'Adagio' },
    { bar: 3, at: 45, bpm: 64, label: 'Prestissimo' },
    { bar: 10, at: 24, bpm: 42, label: 'Adagio · Orgelpunkt' },
    { bar: 12, at: 12, bpm: 59, label: 'Repetitionen über a′' },
    { bar: 16, bpm: 42, label: 'Figuren mit Pedal' },
    { bar: 22, at: 24, bpm: 68, label: 'Prestissimo' },
    { bar: 27, at: 24, bpm: 36, label: 'Schlussakkorde' },
  ],
  // tempo keys (crotchets per minute) between the measured anchor points, one line per bar
  tempo: {
    1: 15.6, '1:6': 37.5, '1:7.5': 13.6, '1:10.5': 15, '1:12': 50, '1:15': 28.1, '1:24': 15.8, '1:30': 75, '1:31.5': 26.5, '1:33': 18, '1:34.5': 50, '1:36': 33.3, '1:39': 30, // 1
    2: 12.2, '2:6': 50, '2:7.5': 12, '2:10.5': 12, '2:12': 60, '2:15': 50, '2:24': 240, '2:36': 46.2, // 2
    '3:12': 22.6, '3:24': 140, '3:45': 75, // 3
    4: 63.1, '4:6': 55.8, '4:18': 55.9, '4:30': 60.9, // 4
    5: 81.8, '5:18': 30, '5:21': 150, '5:45': 42.9, // 5
    6: 57.9, '6:6': 63.1, '6:12': 75.8, '6:18': 38.7, '6:21': 55, '6:24': 66.1, '6:36': 58.9, '6:42': 63.6, // 6
    '7:6': 86.1, '7:12': 102.9, '7:18': 23.1, '7:21': 120, '7:45': 20, // 7
    8: 31.1, '8:2': 39.3, '8:4': 58.3, '8:6': 46, '8:12': 41.2, '8:16': 36.6, '8:18': 76.6, '8:24': 61.5, '8:30': 65, '8:36': 96, '8:42': 104.4, // 8
    9: 77.6, '9:6': 72.5, '9:12': 62.2, '9:18': 57.8, '9:30': 78.9, '9:36': 90.4, '9:42': 81.5, // 9
    10: 56.1, '10:6': 53.1, '10:12': 35.3, '10:24': 37.5, '10:36': 43.6, // 10
    '11:12': 31, '11:13.5': 48.7, '11:18': 46.4, '11:24': 50.5, '11:30': 100.2, '11:33': 32.8, '11:36': 45, '11:45': 50, // 11
    12: 31.6, '12:12': 28.1, '12:21': 98.5, '12:30': 71.2, '12:36': 61.7, '12:42': 65.4, // 12
    13: 57.8, '13:12': 50.6, '13:18': 71.4, '13:24': 88, '13:30': 57, '13:36': 52.7, '13:45': 39, '13:46.5': 72.8, // 13
    14: 93.4, '14:6': 60.3, '14:18': 80.9, '14:24': 67.4, '14:30': 55.6, '14:36': 49.8, '14:42': 56.1, // 14
    15: 75.6, '15:6': 57.9, '15:12': 62.7, '15:18': 50.9, '15:24': 73.8, '15:30': 59.4, '15:36': 44.2, '15:42': 65.6, '15:45': 75, // 15
    16: 31.5, '16:6': 60.9, '16:18': 54.5, '16:24': 48.7, // 16
    17: 37.8, // 17
    18: 43.5, '18:13.5': 50.3, '18:18': 66.3, '18:21': 21.2, '18:22.5': 42.4, '18:30': 51.3, '18:36': 57.2, '18:42': 66.2, // 18
    19: 14.1, '19:1.5': 43, '19:6': 46.3, '19:12': 70.9, '19:18': 52.1, '19:33': 41.6, '19:36': 14.4, '19:42': 82.4, // 19
    20: 69.4, '20:6': 76.6, '20:12': 56.3, '20:18': 51.1, '20:42': 30, // 20
    21: 27.6, '21:21': 45.3, // 21
    '22:24': 45.6, '22:26': 68.3, // 22
    23: 73.9, '23:12': 79.8, '23:18': 85.5, '23:24': 94.9, // 23
    '24:6': 86.4, '24:12': 73.6, '24:18': 63.5, '24:30': 67, '24:36': 78.2, // 24
    25: 64.7, '25:12': 66.5, '25:18': 79.3, '25:30': 74.9, '25:32': 22.2, '25:34': 76.3, '25:36': 79.8, '25:42': 75.4, // 25
    26: 25.9, '26:2': 91.1, '26:8': 23.1, '26:10': 89.2, '26:12': 85.8, '26:18': 76.3, '26:24': 70.8, '26:32': 32.9, '26:34': 88.6, '26:42': 84.6, // 26
    27: 61.8, '27:6': 51.4, '27:12': 46.2, '27:18': 44, '27:24': 60, '27:36': 35.3, // 27
    28: 55.8, '28:24': 29.5, '28:33': 68.9, '28:36': 49.7, '28:39': 68.9, // 28
    29: 56.6, '29:3': 49.3, '29:6': 44.5, '29:9': 41.3, '29:12': 38.5, '29:18': 37.3, '29:21': 30, '29:36': 23.7, // 29
  },
  holds: { '2:10.5': 0.05, '2:12': 0.17 }, // segments slower than 12 bpm: the rest as a hold
  // hand-verified landmarks [bar:at, seconds in the recording, onset | release]
  landmarks: [
    ['1:0', 0.08], ['1:6', 2, 1], ['1:7.5', 2.2], ['1:10.5', 3.3], ['1:12', 3.8], ['1:15', 4.1, 1], ['1:24', 5.7],
    ['1:30', 7.6, 1], ['1:31.5', 7.7], ['1:34.5', 8.4], ['1:36', 8.55], ['1:39', 9, 1], ['2:0', 10.5],
    ['2:6', 12.95, 1], ['2:7.5', 13.1], ['2:10.5', 14.4], ['2:12', 15.2], ['2:15', 15.45, 1], ['2:24', 16.35],
    ['2:36', 16.6], ['3:12', 19.2], ['3:24', 21.85, 1], ['3:45', 22.6], ['4:0', 22.8], ['4:24', 24.9], ['5:0', 26.9],
    ['5:18', 28], ['5:21', 28.5, 1], ['5:45', 29.3], ['6:0', 29.65], ['6:24', 31.7], ['7:0', 33.6], ['7:18', 34.7],
    ['7:21', 35.35, 1], ['7:45', 36.35], ['8:0', 37.1], ['8:12', 38.5], ['8:24', 39.65], ['8:36', 40.6], ['9:0', 41.2],
    ['9:12', 42], ['9:24', 43], ['9:36', 43.9], ['10:0', 44.6], ['10:12', 45.7], ['10:24', 47.4], ['10:36', 49],
    ['11:12', 51.75, 1], ['11:24', 53.1], ['11:36', 54.3], ['11:45', 55.3], ['12:0', 55.6], ['12:12', 57.5, 1],
    ['12:21', 59.1], ['15:45', 72.6], ['16:0', 72.8], ['16:30', 75.9], ['17:0', 77.75], ['17:30', 81.7],
    ['18:0', 84.1], ['18:13.5', 85.65], ['19:18', 91.25], ['19:36', 93.05], ['20:18', 96.85], ['20:42', 99.2],
    ['21:0', 100.2], ['21:21', 104], ['22:0', 107], ['22:26', 109.85], ['23:24', 113], ['24:24', 115.8],
    ['27:0', 124.8], ['27:24', 127.2], ['27:36', 128.2], ['28:0', 129.9], ['28:24', 132.05], ['29:0', 134.75],
    ['29:21', 137.2], ['29:36', 139.7], ['30:0', 142.2], ['30:24', 147.3, 1],
  ],
};
// Fugue and Coda in 'gemessen': NO human data (the recording ends with the Toccata). The
// hand-written interpretation is carried over to the measured player's character ("übertragen,
// nicht gemessen"). Measured Toccata vs. hand-written reading: passagework (Prestissimo, bars
// 12–22, 22–27) 94.5 s vs 67.7 s = 1.40× broader; free passages (calls, bar 10–12, closing chords)
// 52.7 s vs 54.5 s = 0.97×; beat-to-beat tempo variation in passagework about 3× (partly
// measurement noise). Damped transfer: fugue base tempi ÷ 1.40^0.4 (= × 0.874, ♩ 76 → 66), fast
// coda passages ÷ 1.40^0.7 (= × 0.79), slow coda passages (< 60 bpm) unchanged; deviations of the
// tempo keys from their marks (rubato, ritardandi) × 1.4 in fast and × 1.2 in slow passages;
// holds, breaths, entries and agogics unchanged (fermata lengths matched within 3 %).
const TRANSFER_565 = { fugue: { tempo: 0.874, depth: 1.4 }, fast: { tempo: 0.79, depth: 1.4 }, slow: { tempo: 1, depth: 1.2 }, slowBelow: 60, codaFrom: '127' };
// ---------------------------------------------------------------------------
// keyboard voices: Great; echoes on the Choir (bars 6–7, 64–65); the manual episode 73:24–84 on the Swell
const ECHO = { 1: 1, '5:45': 0, '7:45': 1, 64: 0, 66: 1, '73:24': 2, 85: 1 };

const BWV565 = {
  id: 'bwv565', composer: 'J. S. Bach', dates: '1685–1750',
  title: 'Toccata und Fuge d-Moll BWV 565',
  subtitle: 'J. S. Bach (1685–1750) · vollständig · notengetreu nach Mutopia Project (gemeinfrei) · Plenum, Echos auf dem Choir, Schluss mit 32′-Zungen und Tubas',
  source: {
    url: 'https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1780',
    licence: 'gemeinfrei (Public Domain, CC „No rights reserved“)',
    credit: 'Mutopia Project, „Toccata and Fugue in D Minor“ BWV 565 (Mutopia-2011/09/11-1780), LilyPond-Satz nach der Bach-Gesellschaft-Ausgabe 1867',
    short: 'Mutopia Project (gemeinfrei)',
  },
  // timing source of the interpretation 'gemessen' (Toccata); see MEASURED_565
  performanceSource: {
    performer: 'Raphaële Garreau de Labarre',
    instrument: 'Orgel der Église Saint-Maximin, Thionville (Konzertmitschnitt vom 28. 7. 2013)',
    recordist: 'Fredamas (Wikimedia Commons)',
    url: 'https://commons.wikimedia.org/wiki/File:Rapha%C3%ABle_Garreau_de_Labarre_-_Bach_Toccata_en_r%C3%A9_mineur_-_28-07-2013.oga',
    licence: 'CC BY-SA 4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    scope: 'Toccata (Takte 1–30); Fuge und Schluss übertragen, nicht gemessen',
    analysed: '2026-11-17',
    credit: 'Zeitgestaltung der Toccata gemessen an der Aufnahme von Raphaële Garreau de Labarre (Saint-Maximin, Thionville, 2013; Aufnahme: Fredamas, Wikimedia Commons, Lizenz CC BY-SA 4.0); die abgeleiteten Zeitdaten stehen unter derselben Lizenz. Fuge und Schluss: bisherige Gestaltung, an diese Spielweise angepasst (übertragen, nicht gemessen).',
  },
  key: 'd-Moll', unit: 1 / 12, meter: 48, bpm: 76, tempoRange: [56, 88], tempoMax: 200,
  sections: [{ title: 'Toccata', bar: 1 }, { title: 'Fuge', bar: 30, at: 24 }, { title: 'Schluss', bar: 127 }],
  // ---- INTERPRETATION ------------------------------------------------------------------------
  // Reading: vital and rhetorical rather than slow — clear rhythmic profile, runs at a playable
  // virtuoso speed (≈ 90–140 ms per note), proportionate fermatas (≈ 1.2–1.8 s) and breaths
  // (0.2–0.6 s), shaping by direction: runs surge towards their goal, weight and a tiny delay on
  // the arrival, broadening into cadences. Bars 1–3 follow the proportions of the first 30-second
  // demo (buildDemoScore in interaction.js), about 10 % more spacious.
  // Times in the comments are for the default options (tempo 100 %, Freiheit 100 %).
  // Seconds per unit = 5 / bpm (12 units = crotchet). To adjust a passage, change its keys here.
  //
  // marks: the passages' base tempi. "Freiheit 0 %" plays every passage at exactly this tempo
  // (no holds, no breaths, no agogics); every tempo key below is a deviation from its mark.
  marks: [
    { bar: 1, bpm: 40, label: 'Adagio' },
    { bar: 3, at: 45, bpm: 88, label: 'Prestissimo' },
    { bar: 10, at: 24, bpm: 40, label: 'Adagio · Orgelpunkt' },
    { bar: 12, at: 12, bpm: 104, label: 'Repetitionen über a′' },
    { bar: 16, bpm: 60, label: 'Figuren mit Pedal' },
    { bar: 22, at: 24, bpm: 92, label: 'Prestissimo' },
    { bar: 27, at: 24, bpm: 42, label: 'Schlussakkorde' },
    { bar: 30, at: 24, bpm: 76, label: 'Fuga' },
    { bar: 127, at: 24, bpm: 66, label: 'Recitativo' },
    { bar: 130, bpm: 38, label: 'Adagissimo' },
    { bar: 133, at: 24, bpm: 70, label: 'Presto' },
    { bar: 136, at: 36, bpm: 40, label: 'Adagio' },
    { bar: 137, bpm: 76, label: 'Vivace' },
    { bar: 141, bpm: 32, label: 'Molto adagio' },
  ],
  tempo: {
    // ======== TOCCATA ========
    // bars 1–3, the three calls (reference: old demo; target times in brackets)
    1: 40, //           call 1: mordent a–g–a (0.11 s each), A quaver + hold → 1.85 s [1.77]
    '1:6': 22.7, //     breath 0.33 s [0.30]
    '1:7.5': 27.8, //   g f e d: 0.135 s each [0.13]
    '1:10.5': 39.5, //  c♯ (leading note) 0.19 s, a touch longer
    '1:12': 40, //      D + hold → 1.85 s [1.70]
    '1:15': 90, //      rest 0.5 s [0.45]
    '1:24': 40, //      call 2 (octave lower): A → 1.65 s [1.57]
    '1:30': 22.7, //    breath 0.33 s
    '1:31.5': [44, 39], // e f c♯: 0.17 → 0.19 s [0.17]
    '1:36': 40, //      D → 1.75 s [1.60]
    '1:39': 90, //      rest 0.5 s
    2: 40, //           call 3 (two octaves, LH): A → 1.68 s [1.59]
    '2:6': 22.7,
    '2:7.5': 25.9, //   g f e d: 0.145 s [0.14]
    '2:10.5': 37.5, //  c♯ 0.2 s
    '2:12': 40, //      D → 1.95 s [1.80]
    '2:15': 82, //      rest 0.55 s [0.50]
    '2:24': 60, //      low pedal D alone 1.0 s [0.90]
    '2:36': 30, //      diminished chord piled up from the bottom (0.3 s per note), 4.0 s [3.6]
    '3:12': 31.6, //    resolution chord 1.9 s [1.75]; pedal D in all 6.9 s [6.3]
    '3:24': 175, //     silence 0.6 s [0.55]
    // bars 4–7 Prestissimo: each half-bar wave gathers and settles on its two longer notes
    '3:45': 80, //      up-beat c♯ 0.19 s
    4: [82, 96], '4:18': [92, 84], '4:24': [86, 98], '4:42': [94, 84], // 0.12 → 0.10 s per note
    5: [88, 98], '5:18': 72, //  goal a: weight (0.21 s + delay)
    '5:21': 120, //     silence 1.0 s before the echo
    '5:45': 78, //      ECHO on the Choir, slightly held back
    6: [80, 90], '6:18': [86, 80], '6:24': [82, 92], '6:42': [88, 80],
    7: [82, 90], '7:18': 66, '7:21': 120,
    '7:45': 80, //      back on the Great: up-beat a
    // bars 8–10 descending broken-chord sequence: surge, then slow into the pedal D
    8: [84, 100], '8:24': [100, 104], 9: [104, 96], '9:24': [96, 90], 10: [90, 72],
    '10:24': 66, //     pedal D alone 0.9 s
    '10:36': 44, //     diminished seventh over the pedal: 2.7 s
    '11:12': 36, //     the held b♭ speaks alone
    '11:13.5': [62, 80], // run down a g f e d c♯ b: gathering (0.12 → 0.094 s)
    '11:24': [64, 52], //  c♯ a c♯: broadening
    '11:33': 54, '11:36': [44, 34], // trill on f, slowing
    '11:45': 32, //     e: last step into the cadence
    12: 40, //          d minor chord 1.5 s + fermata
    // bars 12–15: semiquavers over the repeated a′ — one long wave up to b♭ (13) and down to d (16)
    '12:12': 120, //    silence after the fermata
    '12:21': [92, 104], 13: [104, 112], '13:18': [112, 106], 14: [106, 100], 15: [100, 84],
    // bars 16–21: dialogue figures (demisemiquavers) with the pedal quavers
    16: 52, //          arrival on d
    '16:6': 60, '16:36': [60, 56],
    17: 56, //          the repeat a little held back
    '17:36': [56, 50],
    18: 46, //          A major chord: weight
    '18:12': 46, '18:13.5': [62, 82], // run up to b♭′′: surging…
    '19:6': [80, 62], //  …and opening out into the top note
    '19:12': 48, //     b♭′′
    '19:18': 58, 20: 58, '20:36': [58, 50],
    21: 46, //          chord on c♯ over g: weight
    '21:9': [52, 62],
    '21:24': [64, 82], // descending run: pressing into the diminished chord of bar 22
    22: 36, //          diminished seventh on c♯ over G: 3.3 s + fermata
    // bars 22–27 Prestissimo: long wave down (22–24) and up (25–27) to the A chord
    '22:24': 92, '22:26': [86, 98], 23: [98, 104], 24: [104, 96], 25: [92, 100], 26: [100, 108],
    27: [106, 96], '27:12': [96, 76],
    // bars 27–30 closing chords, very broad; the pedal recitative descends to the low D
    '27:24': 44, '27:36': 42,
    28: 38, //          g minor
    '28:12': 46, '28:18': [50, 44], // pedal a g
    '28:24': 40, //     A7
    '28:33': [50, 46], 29: [48, 40], // pedal line, broadening
    '29:24': [36, 30], '29:36': 28,
    30: 30, //          final d minor chord 4 s + fermata, then silence before the fugue
    // ======== FUGE (base ♩ = 76) ========
    '30:24': 72, '30:27': [70, 74], 31: [74, 76], 32: 76, //       subject (alto)
    '32:24': [76, 72], '32:27': 74, 33: [74, 77], 34: 77, //         answer (soprano)
    '34:24': 78, 35: [78, 80], 36: 80, 37: [80, 78], 38: [78, 74], // episode 1, falling sequence: flowing
    39: [74, 70], '39:12': [70, 64], //                               relax into the cadence 39:24
    '39:24': 74, 40: [74, 77], 41: 77, //                             subject (soprano, high)
    42: 78, 43: 78, 44: [78, 76], //                                  chordal sequence 42–44
    45: [76, 72], 46: [72, 62], //                                    ritardando into the half close (47)
    47: 72, '47:24': [72, 70], 48: [72, 74], //                       a tempo, two voices; entry a minor
    49: [74, 77], 50: [77, 79], 51: [79, 72], '51:36': [72, 64], //   building, then holding back for the pedal
    52: 66, '52:24': [66, 70], 53: [70, 72], //                        FIRST PEDAL ENTRY (g minor): broad
    54: [72, 76], 55: [76, 80], 56: [80, 76], 57: [76, 64], //         chromatic bass rising: press on, cadence F
    '57:24': 74, 58: 76, 59: [76, 70], '59:24': 74, //                 subject in F major (tenor), manuals only
    60: [74, 80], 61: [80, 84], //                                     rising sequence: accelerando
    62: 78, 63: [78, 74], //                                           Great …
    64: 72, 65: [72, 70], //                                           … echo on the Choir, held back
    66: 76, 67: 78, 68: 79, 69: [79, 75], 70: [75, 70], //             falling arpeggio sequence
    '70:24': 75, 71: [75, 77], 72: [77, 72], '72:24': [72, 66], 73: [66, 64], // subject (soprano), scale down
    '73:24': 70, 74: [70, 72], 75: 72, 76: [72, 70], //                MANUAL EPISODE on the Swell: intimate
    77: [70, 73], 79: [73, 76], 81: [76, 78], 82: [78, 76], 83: [76, 68], // rising sequence 77–82, back down
    84: 66, '84:36': [66, 60], //                                      echo fragments, hesitating
    85: [68, 78], '85:24': [72, 80], 86: [78, 72], //                  Great: rising scales surge
    '86:24': 64, '86:27': 66, 87: [66, 70], 88: 70, //                 SECOND PEDAL ENTRY (c minor): an event; trills
    89: [70, 74], 90: 74, 91: [74, 76], 92: [76, 70], //               walking bass
    93: 70, 94: [70, 75], 95: [74, 62], '95:36': [62, 54], //          subject over the pedal D, big ritardando → g minor
    96: 72, '96:24': [72, 62], //                                      cadence c minor (97)
    97: 72, 98: 74, 99: [74, 70], //                                   two voices, lighter
    100: [72, 76], 101: [76, 78], 102: [78, 79], 103: 78, 104: [78, 72], // building again
    105: [72, 70], '105:24': 74, //                                    subject (tenor) over the held A
    106: [74, 77], 107: [77, 80], 108: [80, 84], 109: [84, 70], //      bariolage climbing to the climax
    '109:24': 58, //                                                   A major climax chord
    '109:36': [62, 70], 110: [70, 74], '110:24': [74, 66], 111: [66, 60], // PEDAL SOLO: free, declamatory
    '111:24': 68, 112: [72, 76], '112:18': [76, 68], '112:24': 74, //  full plenum, cadence d minor
    113: [76, 70], '113:24': 74, 114: [76, 64], //                     cadence F, then towards the pedal D
    115: 70, 116: [70, 72], 117: [72, 74], 118: [74, 76], 119: [76, 70], // repeated pedal D (dominant of g): tension grows
    120: [72, 76], 121: [76, 78], 122: [76, 64], //                     pedal sequence on the subject head
    123: [70, 60], //                                                  into the tonic pedal point
    124: 66, '124:24': [66, 70], 125: [70, 72], '125:24': [72, 64], //  last entry over the pedal D
    126: [60, 48], '126:24': [48, 38], //                              GRAND ALLARGANDO into the deceptive cadence
    127: 34, //                                                        B♭ chord: 3.5 s + fermata
    // ======== SCHLUSS ========
    '127:24': [62, 80], 128: [78, 82], '128:24': [82, 74], 129: [74, 64], '129:24': [62, 48], // Recitativo: groups surge, sink
    130: 38, '130:24': 36, '130:36': 34, 131: [32, 30], //             Adagissimo chords
    '131:24': 56, '131:27': [60, 48], //                               pedal recitative
    132: 40, '132:18': 34, '132:24': 30, 133: 30,
    '133:24': [64, 76], 134: [76, 82], '134:24': [82, 74], 135: [74, 80], '135:24': [78, 68], // Presto: surges
    136: [70, 78], '136:24': [76, 56],
    '136:36': 38, //                                                   Adagio
    137: [70, 78], 138: [78, 82], 139: [82, 84], 140: [80, 66], '140:24': [62, 44], // Vivace: urgent, then broadening
    141: 34, '141:24': [34, 30], 142: [30, 26], '142:36': 24, //       Molto adagio: plagal close
    143: 30, //                                                        last chord 8 s + hold + reverb
  },
  // fermatas (notes ending there are held this much longer, everything later moves on)
  holds: {
    '1:6': 1.1, '1:15': 1.475, '1:30': 0.9, '1:39': 1.375, '2:6': 0.93, '2:15': 1.575, // the three calls
    '5:18': 0.05, '7:18': 0.06, //                     goal notes of the Prestissimo waves
    '10:24': 0.1, '12:0': 0.1, '12:12': 1.3, //        pedal entry; arrival and fermata on the d minor chord
    '16:0': 0.08, '18:0': 0.1, '19:12': 0.1, '21:0': 0.1, // agogic weight on chord arrivals
    '22:0': 0.18, '22:24': 0.5, //                     delay before / fermata on the diminished chord
    '27:24': 0.15, '27:36': 0.12, '28:0': 0.12, '28:24': 0.12, '30:0': 0.2, '30:24': 0.6, // closing chords
    '39:24': 0.12, '57:24': 0.15, '62:0': 0.08, '70:24': 0.08, '86:27': 0.15, '93:0': 0.12, // fugue cadences / arrivals
    '96:0': 0.25, '97:0': 0.2, '109:24': 0.25, '111:24': 0.2, '112:24': 0.08, '113:24': 0.08, '115:0': 0.12,
    '123:0': 0.15, '124:0': 0.25, '127:0': 0.35, '127:24': 1.2, //   deceptive cadence
    '130:0': 0.25, '133:24': 1.0, '136:36': 0.2, '137:0': 0.3, '141:0': 0.4, '143:0': 0.3, // coda
    '144:0': 1.2, //                                   final chord
  },
  // breaths (silence: notes ending there stop, then this much time passes; notes across are held)
  breaths: {
    '30:24': 1.3, //  before the fugue
    '47:0': 0.2, '52:0': 0.25, '64:0': 0.18, '66:0': 0.12, '73:24': 0.3, '85:0': 0.2, // cadences, echo, manual changes
    '131:24': 0.6, '133:24': 0.4, //                   Adagissimo
  },
  // fugue subject entries: a tiny breath before, first note slightly lengthened (seconds)
  entries: [
    { at: '30:27', first: 0.06 }, //                   subject, alto, d minor
    { at: '32:27', breath: 0.06, first: 0.05 }, //     answer, soprano
    { at: '39:27', breath: 0.08, first: 0.06 }, //     subject, soprano (high)
    { at: '47:27', breath: 0.05, first: 0.04 }, //     a minor
    { at: '49:3', breath: 0.05, first: 0.04 }, //      tenor
    { at: '52:3', first: 0.08 }, //                    PEDAL, g minor
    { at: '57:27', breath: 0.06, first: 0.05 }, //     F major, tenor
    { at: '70:27', breath: 0.06, first: 0.05 }, //     d minor, soprano
    { at: '86:27', first: 0.08 }, //                   PEDAL, c minor
    { at: '93:3', breath: 0.05, first: 0.05 }, //      g minor over the pedal D
    { at: '105:27', breath: 0.05, first: 0.05 }, //    d minor, tenor over the held A
    { at: '109:27', first: 0.1 }, //                   PEDAL SOLO
    { at: '120:3', breath: 0.04, first: 0.05 }, //     pedal, subject head
    { at: '124:6', first: 0.05 }, //                   last entry over the pedal point
  ],
  // agogics: the first `len` units of every `every`-unit group a little longer (depth = fraction)
  agogic: [
    { from: '3:45', to: '8', every: 6, len: 2, depth: 0.05 }, //      Prestissimo: three-note groups
    { from: '8', to: '10:24', every: 12, len: 2, depth: 0.06 }, //    six-note broken chords
    { from: '22:26', to: '27:24', every: 12, len: 2, depth: 0.05 }, // diminished arpeggios
    { from: '30:24', to: '127', every: 12, len: 3, depth: 0.03 }, //  fugue: each beat
    { from: '31', to: '127', every: 48, len: 3, depth: 0.04 }, //     fugue: each downbeat
    { from: '109:36', to: '111:24', every: 12, len: 3, depth: 0.1 }, // pedal solo: declamatory
  ],
  // articulation: defaults, then per passage / voice (last matching range wins; voice = 'pedal',
  // 'manuals' or part of a voice name). art = sounding fraction, gaps clamped to [minGap, maxGap] s.
  art: 0.9, maxGap: 0.1, minGap: 0.015,
  articulation: [
    { from: '1', to: '3:45', art: 0.88, maxGap: 0.22 }, //            calls: ~90 %, then a clear lift
    { from: '1', to: '3:45', voice: 'pedal', art: 0.97, maxGap: 0.06 },
    { from: '3:45', to: '10:24', art: 0.88, maxGap: 0.05 }, //        brilliant runs: lightly detached
    { from: '10:24', to: '12:12', art: 0.95, maxGap: 0.08 }, //       chords full length
    { from: '11:13.5', to: '11:36', art: 0.88, maxGap: 0.04 },
    { from: '12:12', to: '16', art: 0.88, maxGap: 0.04 },
    { from: '12:12', to: '16', voice: 'Linke Hand (a)', art: 0.7, minGap: 0.035 }, // repeated a′ clearly separated
    { from: '16', to: '22', art: 0.85, maxGap: 0.06 }, //             dialogue figures: crisp
    { from: '16', to: '22', voice: 'pedal', art: 0.95, maxGap: 0.06 },
    { from: '18', to: '18:12', art: 0.96 }, { from: '21', to: '21:9', art: 0.96 },
    { from: '22', to: '22:26', art: 0.97, maxGap: 0.06 },
    { from: '22:26', to: '27:24', art: 0.88, maxGap: 0.04 },
    { from: '27:24', to: '30:24', art: 0.95, maxGap: 0.1 }, //        closing chords: organ legato
    { from: '30:24', to: '127', art: 0.9, maxGap: 0.07 }, //          fugue: singing, articulated
    { from: '30:24', to: '127', voice: 'pedal', art: 0.93, maxGap: 0.06 },
    { from: '52:24', to: '54', voice: 'Oberstimme (a)', art: 0.8 }, // repeated d″ quavers
    { from: '52', to: '54', voice: 'Linke Hand (a)', art: 0.82 },
    { from: '73:24', to: '85', art: 0.93, maxGap: 0.05 }, //          manual episode: more legato
    { from: '127', to: '127:24', art: 0.97, maxGap: 0.1 },
    { from: '127:24', to: '130', art: 0.86, maxGap: 0.04 }, //        recitative groups
    { from: '130', to: '133:24', art: 0.96, maxGap: 0.1 },
    { from: '131:24', to: '132', voice: 'pedal', art: 0.88 },
    { from: '133:24', to: '136:36', art: 0.86, maxGap: 0.04 },
    { from: '137', to: '141', art: 0.8, minGap: 0.03 }, //            Vivace: repeated chords separated
    { from: '137', to: '141', voice: 'pedal', art: 0.85 },
    { from: '141', to: '144', art: 0.97, maxGap: 0.08 },
  ],
  ornament: { mordent: 0.11, trill: 0.1 },
  arpeggios: [{ bar: 2, at: 36, step: 0.3 }],
  humanize: { jitter: 0.006, spread: 0.01, spreadMax: 0.04 },
  scale: ['d', 'e', 'f', 'g', 'a', 'bb', 'c', 'c#', 'b'],
  accidentals: { eb: 'Neapolitaner / c-Moll- und g-Moll-Episoden', f: '', 'f#': 'g-Moll (Dominante D-Dur)', 'g#': 'Leitton zu a (Dominante A-Dur)', ab: 'c-Moll-Episode (Takte 86–99), Triller a♭', b: '' },
  form: [{ from: 1, to: 143 }],
  registration: {
    stops: [
      // the first demo's level: Great chorus 16-8-4-2⅔-2 + mixture (no reeds) …
      'great-hohl-flute', 'great-open-diapason-4', 'great-open-diapason-3', 'great-harmonic-flute', 'great-open-diapason-2', 'great-octave',
      'great-open-diapason-1', 'great-principal', 'great-super-octave', 'great-double-open-diapason', 'great-quint', 'great-octave-quint',
      'great-fifteenth', 'great-mixture',
      // … Swell chorus with 16′ and reeds 8-4 (coupled) …
      'swell-open-diapason', 'swell-bourdon', 'swell-claribel-flute', 'swell-principal', 'swell-super-octave', 'swell-mixture',
      'swell-octave-quint', 'swell-fourniture', 'swell-trumpet', 'swell-double-open-diapason', 'swell-clarion', 'swell-oboe', 'swell-harmonic-piccolo',
      // … full Pedal with 32′ Double Open Wood, Trombone and Bombard
      'pedal-double-open-wood', 'pedal-open-wood-i', 'pedal-open-diapason-i', 'pedal-violone', 'pedal-octave-wood', 'pedal-principal',
      'pedal-super-octave', 'pedal-mixture', 'pedal-trombone', 'pedal-bombard',
      // Choir (echo manual): diapason chorus 8-4-2 + mixture
      'choir-open-diapason', 'choir-gemshorn', 'choir-flageolet', 'choir-mixture',
    ],
    couplers: ['swell-to-great', 'great-to-pedal', 'swell-to-pedal'], tremulants: [],
    swell: { 'swell-swell-pedal': 0.8, 'solo-swell-pedal': 0.7 },
  },
  changes: [
    // ---- Toccata
    { bar: 10, at: 24, on: ['great-tromba', 'great-harmonic-trumpet', 'pedal-ophicleide'] }, // pedal D, diminished chord, cadence
    { bar: 12, at: 12, off: ['great-tromba', 'great-harmonic-trumpet', 'pedal-ophicleide'], swell: { 'swell-swell-pedal': 0.7 } }, // lighter semiquavers
    { bar: 12, at: 21, ramp: { id: 'swell-swell-pedal', from: 0.7, to: 0.9, bars: 3.5 } }, // crescendo of the long wave
    { bar: 16, swell: { 'swell-swell-pedal': 0.8 } },
    { bar: 18, ramp: { id: 'swell-swell-pedal', from: 0.8, to: 1, bars: 4 } }, //  building towards bar 22
    { bar: 22, on: ['great-tromba', 'great-harmonic-trumpet', 'pedal-ophicleide'] }, // diminished chord: Great reeds to the end
    { bar: 27, at: 24, on: ['great-fourniture', 'swell-double-trumpet', 'pedal-double-open-diapason'] }, // closing chords
    // ---- Fuge, stage 1 (in the silence before the subject): clear and moderate
    {
      bar: 30, at: 24,
      off: ['great-hohl-flute', 'great-open-diapason-4', 'great-open-diapason-1', 'great-double-open-diapason', 'great-quint', 'great-octave-quint',
        'great-mixture', 'great-fourniture', 'great-tromba', 'great-harmonic-trumpet',
        'swell-bourdon', 'swell-mixture', 'swell-octave-quint', 'swell-fourniture', 'swell-trumpet', 'swell-double-open-diapason', 'swell-clarion',
        'swell-harmonic-piccolo', 'swell-double-trumpet', 'choir-mixture',
        'pedal-double-open-wood', 'pedal-double-open-diapason', 'pedal-violone', 'pedal-super-octave', 'pedal-mixture', 'pedal-trombone',
        'pedal-bombard', 'pedal-ophicleide'],
      swell: { 'swell-swell-pedal': 0.55 },
    },
    { bar: 39, at: 24, ramp: { id: 'swell-swell-pedal', from: 0.55, to: 0.7, bars: 2 } }, //  third entry, soprano
    // stage 2: first pedal entry (52) — fuller chorus, pedal reed
    { bar: 52, on: ['great-open-diapason-1', 'great-octave-quint', 'great-mixture', 'swell-mixture', 'swell-trumpet', 'pedal-violone', 'pedal-super-octave', 'pedal-trombone'], swell: { 'swell-swell-pedal': 0.7 } },
    { bar: 54, ramp: { id: 'swell-swell-pedal', from: 0.7, to: 0.95, bars: 3 } }, //   rising chromatic bass
    { bar: 57, at: 24, ramp: { id: 'swell-swell-pedal', from: 0.95, to: 0.7, bars: 1 } }, // F major entry, manuals only
    { bar: 60, ramp: { id: 'swell-swell-pedal', from: 0.7, to: 0.9, bars: 2 } }, //    rising sequence
    { bar: 66, swell: { 'swell-swell-pedal': 0.85 } },
    // manual episode 73–84 on the Swell: flues only, box closer, then a long crescendo 77–83
    { bar: 73, at: 24, off: ['swell-trumpet', 'swell-mixture'], swell: { 'swell-swell-pedal': 0.5 } },
    { bar: 77, ramp: { id: 'swell-swell-pedal', from: 0.5, to: 0.8, bars: 6 } },
    { bar: 84, swell: { 'swell-swell-pedal': 0.6 } }, //                                echo fragments
    { bar: 85, on: ['swell-trumpet', 'swell-mixture'], ramp: { id: 'swell-swell-pedal', from: 0.6, to: 0.85, bars: 1 } },
    // stage 3: second pedal entry (86) — 16′ on the Great, 32′ and Bombard in the pedal
    { bar: 86, on: ['great-double-open-diapason', 'great-quint', 'great-fourniture', 'swell-octave-quint', 'swell-fourniture'] },
    { bar: 86, at: 24, on: ['pedal-double-open-wood', 'pedal-mixture', 'pedal-bombard'] },
    { bar: 93, ramp: { id: 'swell-swell-pedal', from: 0.85, to: 1, bars: 3 } }, //      subject over the pedal D
    { bar: 97, at: 12, ramp: { id: 'swell-swell-pedal', from: 1, to: 0.7, bars: 1 } }, // two voices, lighter
    { bar: 100, ramp: { id: 'swell-swell-pedal', from: 0.7, to: 1, bars: 5 } }, //       building to the climax 109
    { bar: 109, at: 24, on: ['pedal-ophicleide'] }, //                                  pedal solo
    // stage 4: manuals re-enter (111:27) with the Great reeds
    { bar: 111, at: 24, on: ['great-tromba', 'great-harmonic-trumpet', 'swell-double-trumpet', 'swell-clarion', 'swell-double-open-diapason'], swell: { 'swell-swell-pedal': 1 } },
    { bar: 120, on: ['great-octave-tromba', 'pedal-clarion'] }, //                       pedal sequence
    { bar: 124, on: ['great-contra-tromba', 'pedal-double-open-diapason'] }, //          tonic pedal point
    // ---- Schluss: Tubas (Solo/Bombard coupled), then 32′ reeds, then everything
    {
      bar: 127, at: 24,
      on: ['bombard-tuba', 'bombard-tuba-clarion', 'solo-to-great', 'solo-to-pedal', 'great-harmonic-clarion', 'great-cymbale'],
      swell: { 'solo-swell-pedal': 1 },
    },
    { bar: 130, on: ['pedal-double-ophicleide', 'pedal-double-trombone', 'great-posaune'] }, // Adagissimo: 32′ reeds
    { bar: 141, on: ['bombard-tuba-mirabilis', 'bombard-contra-tuba', 'great-harmonics'] }, // Molto adagio
  ],
  voices: [
    // <generated-voices>
    { name: 'Rechte Hand, Oberstimme (a)', manual: 1, manualFrom: ECHO, from: 1, bars: [
      'a5:6{m:g5} r:1.5 g5:0.75 f5 e5 d5 c#5:1.5 d5:3 r:9 a4:6{m:g4} r:1.5 e4 f4 c#4 d4:3 r:9', // 1
      'r:36 bb3+c#4+e4:12~', // 2
      'bb3+c#4+e4:12 d4 r:21 c#4:3', // 3
      'd4:2 e4 c#4 d4 e4 c#4 d4 e4 c#4 d4:3 e4 f4:2 g4 e4 f4 g4 e4 f4 g4 e4 f4:3 g4', // 4
      'a4:2 bb4 g4 a4 bb4 g4 a4 bb4 g4 a4:3 r:24 c#5:3', // 5
      'd5:2 e5 c#5 d5 e5 c#5 d5 e5 c#5 d5:3 e5 f5:2 g5 e5 f5 g5 e5 f5 g5 e5 f5:3 g5', // 6
      'a5:2 bb5 g5 a5 bb5 g5 a5 bb5 g5 a5:3 r:24 a5:3', // 7
      'g5:2 bb5 e5 g5 bb5 e5 f5 a5 d5 f5 a5 d5 e5 g5 c5 e5 g5 c5 d5 f5 bb4 d5 f5 bb4', // 8
      'c5:2 e5 a4 c5 e5 a4 bb4 d5 g4 bb4 d5 g4 a4 c5 f4 a4 c5 f4 g4 bb4 e4 g4 bb4 e4', // 9
      'f4:2 a4 d4 f4 a4 d4 e4 g4 c#4 e4 g4 c#4 r:12 c#4+e4+g4~', // 10
      'c#4+e4+g4:12 r:36', // 11
      'f4:12 r:9 a4:3 d5 e5 f5 d5 e5 f5 g5 e5', // 12
      'f5:3 g5 a5 f5 g5 a5 bb5 g5 a5 f5 g5 e5 f5 d5 e5 c#5', // 13
      'd5:3 a4 bb4 g4 a4 f4 g4 e4 f4 d4 g4 e4 f4 d4 e4 c#4', // 14
      'd4:3 a3 bb3 g3 a3 f3 g3 e3 f3 d3 g3 e3 f3 d3 e3 c#3', // 15
      'd3:6 r:1.5 f4 bb4 f4 r e4 a4 e4 r d4 g4 d4 r:3 e4:1.5 a4 r:3 f4+bb4 r e4+a4 r d4+g4', // 16
      'e4+a4:6 r:1.5 f4 bb4 f4 r e4 a4 e4 r d4 g4 d4 r:3 e4:1.5 a4 r:3 f4+bb4 r e4+a4 r d4+g4', // 17
      'a4:13.5 g4:1.5 f4 e4 d4 c#4 b3 c#4 a3 b3 c#4 d4 e4 f4 g4 a4 g4 f4 e4 f4 d4 f4 a4 c#5', // 18
      'd5:1.5 a4 b4 c#5 d5 e5 f5:0.75 g5 a5:1.5 bb5:6 r:3 f5+bb5 r e5+a5 r d5+g5 c#5+e5+a5:6 r:1.5 f5 bb5 f5', // 19
      'r:1.5 e5 a5 e5 r d5 g5 d5 r:3 e5:1.5 a5 r:3 f5+bb5 r e5+a5 r d5+g5 c#5+e5+a5:6 f4+b4', // 20
      'c#5:9 b4:3 a4 c#5 e5:1.5 g5 bb5:3 a5:1.5 g5 f5 e5 f5 e5 d5 c#5 d5 c5 bb4 a4 g4 f4 e4 d4', // 21
      'c#5:26 e5:2 c#5 bb4 c#5 bb4 c#5 e5 c#5 bb4 c#5 bb4', // 22
      'c#5:2 e5 c#5 bb4 c#5 bb4 c#5 e5 c#5 bb4 c#5 bb4 g4 bb4 g4 e4 g4 e4 g4 bb4 g4 e4 g4 bb4', // 23
      'g4:2 bb4 g4 e4 g4 e4 g4 bb4 g4 e4 g4 e4 c#4 e4 c#4 bb3 c#4 bb3 c#4 e4 c#4 bb3 c#4 bb3', // 24
      'c#4:2 e4 c#4 bb3 c#4 bb3 c#4 e4 c#4 bb3 c#4 bb3 c#4 e4 c#4 e4 g4 e4 c#4 e4 c#4 e4 g4 e4', // 25
      'c#4:2 e4 c#4 e4 g4 e4 c#4 e4 c#4 e4 g4 e4 g4 bb4 g4 bb4 g4 bb4 g4 bb4 g4 bb4 g4 bb4', // 26
      'c#5:2 bb4 c#5 e5 c#5 e5 c#5 e5 c#5 e5 c#5 e5 a4+c#5+e5+a5:12 a4+d5+f5+a5', // 27
      'bb4+d5+g5:12 r a4+c#5+e5+g5 r', // 28
      'r:21 a4+c#5:3 f4+a4+d5:6 f4 e4:12', // 29
      'd4:24 r', // 30
      'r:48', // 31
      'r:27 d5:3 c5 d5 bb4 d5 a4 d5', // 32
      'g4:3 d5 f#4 d5 g4 d5 a4 d5 bb4 d5 d4 d5 e4 d5 f#4 d5', // 33
      "g4:3 d5 f#4 d5 g4 d5 a4 d5 bb4:6' d5' bb4' d5'", // 34
      'eb5:6 g4 eb5 g4 c5 a4 c5 a4', // 35
      'd5:6 f4 d5 f4 bb4 g4 bb4 g4', // 36
      'c#5:6 e4 c#5 e4 a4 f4 a4 f4', // 37
      'g4:6 c#4 g4 c#4 f4 d4 f4 d4', // 38
      'e4:6 bb3 e4 bb3 r:3 a5 g5 a5 f5 a5 e5 a5', // 39
      'd5:3 a5 c#5 a5 d5 a5 e5 a5 f5 a5 a4 a5 b4 a5 c#5 a5', // 40
      'd5:3 a5 c#5 a5 d5 a5 e5 a5 f5 a5 e5 a5 d5 a5 c5 a5', // 41
      'bb4:3 a5 c5 a5 d5 g5 bb4 g5 e5 g5 d5 g5 c5 g5 bb4 g5', // 42
      'a4:3 g5 bb4 g5 c5 f5 a4 f5 d5 f5 c5 f5 bb4 f5 a4 f5', // 43
      'g4:3 f5 a4 f5 bb4 e5 g4 e5 c#5 e5 bb4 e5 a4 e5 g4 e5', // 44
      'f4:3 e5 g4 e5 a4 d5 f4 d5 e4 e5 e4 e5 f4 d5 f4 d5', // 45
      'bb4:3 c#5 bb4 c#5 a4 d5 f4 d5 e4 e5 e4 e5 f4 d5 f4 d5', // 46
      'r:3 d5 c#5 d5 b4 d5 c#5 b4 c#5:12 r', // 47
      'r:3 d5 c#5 d5 f5 d5 c#5 b4 c#5:12 e5~', // 48
      'e5:6 d5:12 c#5:6 c5:12 bb4', // 49
      'a4:12 a4 g4 g4', // 50
      'f#4:6 a4:12 eb5:6 d5:12 r:6 g5~', // 51
      'g5:6 f#5 g5:12 bb4:6 d5 d5 d5', // 52
      'd5:6 d5 d5 d5 d5 d5 d5 d5', // 53
      'd5:3 g5 f5 g5 e5 f5 d5 e5 c5 a5 g5 a5 f5 g5 e5 f5', // 54
      'd5:3 bb5 a5 bb5 g5 a5 f5 g5 e5 c6 bb5 c6 a5 bb5 g5 a5', // 55
      'f5:3 eb5 d5 c5 d5 c5 bb4 a4 bb4 d5 bb4 a4 g4 bb4 g4 f4', // 56
      'e4:3 f4 g4 a4 bb4 d5 c5 bb4 a4:12 c5:6 bb4', // 57
      'a4:6 g4 a4 bb4 c5 e4 f4 g4', // 58
      'a4:6 g4 a4 bb4 c5:3 bb4 a4 g4 f4 eb4 d4 c4', // 59
      'd5:3 c5 bb4 a4 g4 f4 e4 d4 e5 d5 c5 bb4 a4 g4 f4 e4', // 60
      'f5:3 e5 d5 c5 bb4 a4 g4 f4 g5 f5 e5 d5 c5 bb4 a4 g4', // 61
      'a5:3 f5 e5 f5 c5 f5 e5 f5 a5 f5 e5 f5 c5 f5 e5 f5', // 62
      'g5:3 e5 d5 e5 c5 e5 d5 e5 g5 e5 d5 e5 c5 e5 d5 e5', // 63
      'a5:3 f5 e5 f5 c5 f5 e5 f5 a5 f5 e5 f5 c5 f5 e5 f5', // 64
      'g5:3 e5 d5 e5 c5 e5 d5 e5 g5 e5 d5 e5 c5 e5 d5 e5', // 65
      'f5:3 g5 f5 e5 d5 c5 b4 a4 b4 g4 b4 d5 f5 a5 f5 d5', // 66
      'b4:3 g4 b4 d5 f5 a5 f5 d5 bb4 g4 bb4 c5 e5 g5 e5 c5', // 67
      'bb4:3 g4 bb4 c5 e5 g5 e5 c5 a4 f4 a4 c5 d5 f5 d5 bb4', // 68
      'a4:3 f4 a4 c5 d5 f5 d5 bb4 g4 e4 g4 bb4 c#5 e5 c#5 bb4', // 69
      'g4:3 e4 g4 bb4 c#5 e5 c#5 bb4 r a5 g5 a5 f5 a5 e5 a5', // 70
      'd5:3 a5 c#5 a5 d5 a5 e5 a5 f5 a5 a4 a5 b4 a5 c#5 a5', // 71
      'd5:3 a5 c#5 a5 d5:6 e5 d5 c5 bb4 a4', // 72
      'bb4:3 a4 g4 f4 e4 d4 c#4 b3 r:24', // 73
      ...rests(11), // 74–84
      'r:15 f4:3 e4 d4 a4 r:12 e5:3 d5 c#5', // 85
      'd5:3 eb5:1.5 d5 c5 bb4 a4 g4 f#4:6 a4:12 g4:6 c5 b4', // 86
      'eb5:6 d5 eb5 b4 c5 b4 c5 d5', // 87
      'eb5:6 d5 eb5 f5 g5:24~{t:ab5}', // 88
      'g5:48~', // 89
      'g5:27 g5:3 f5 g5 eb5 f5 d5 eb5', // 90
      'c5:3 f5 eb5 f5 d5 eb5 c5 d5 bb4 eb5 d5 eb5 c5 d5 bb4 c5', // 91
      'a4:3 d5 c5 d5 bb4 c5 a4 bb4 g4 bb4 a4 bb4 c5 bb4 a4 g4', // 92
      'f#4:6 a4 d5:3 g4 c5 f#4 bb4 g4 d5 a4 bb4 g4 a4 f#4', // 93
      'g4:3 d5 f#4 d5 g4 d5 a4 d5 bb4 g4 d5 a4 bb4 g4 c5 a4', // 94
      'd5:3 c5 bb4 a4 bb4 a4 bb4 g4 a4 bb4 c5 d5 eb5 d5 c5 d5', // 95
      'bb4:3 c5 a4 bb4 g4:6 b4 c5:3 eb5 f5 g5 ab5 g5 f5 g5', // 96
      'eb5:3 f5 d5 eb5 c5:6 bb4 a4 bb4:12 a4:6~', // 97
      'a4:6 g4:12 f#4:6 f4 eb4:12 d4:3 bb4', // 98
      'a4:3 bb4 a4 g4 f#4 eb5 d5 c5 bb4 a5 g5 f#5 g5:9 f5:3', // 99
      'eb5:3 f5 d5 eb5 c#5:12 d5 c5', // 100
      'bb4:12 a4:6 c#5 d5 e5 f5:12', // 101
      'e5:24 d5:18 f5:6', // 102
      'g5:6 d5 c#5 d5 e5 d5 c#5 d5', // 103
      'e5:6 d5 c#5 d5 e5 g5 f5 d5', // 104
      'bb4:6 e5 d5 d5 c#5:12 d5:6 e5', // 105
      'f5:6 e5 f5 c#5 d5 c#5 d5 e5', // 106
      'f5:6 e5 f5 g5 a5:3 bb5 g5 a5 f5 g5 e5 f5', // 107
      'd5:3 a4 c#5 a4 d5 a4 e5 a4 f5 a4 e5 a4 f5 a4 g5 a4', // 108
      'a5:3 a4 e5 a4 f5 a4 g5 a4 a5:12 r', // 109
      'r:48', // 110
      'r:27 e5:3 d5 c#5 d5:6 r:3 f5', // 111
      'e5:3 f5 g5 a5 bb5 a5 g5 a5 f5:6 e5 d5:3 e5 f5 eb5', // 112
      'd5:3 c5 bb4 a4 g4 a4 bb4 c5 a4:12 r:6 c5~', // 113
      'c5:6 bb4 r g5 eb5:3 f5 d5 eb5 c5 bb4 a4 g4', // 114
      'a4:12 r:36', // 115
      'r:48', // 116
      'r:12 c4:3 eb4 c4 bb3 r:12 c4:3 eb4 c4 bb3', // 117
      'r:12 g4:3 bb4 g4 d4 r:12 g4:3 bb4 g4 d4', // 118
      'r:12 f#4:3 a4 f#4 eb4 r:12 f#4:3 a4 f#4 eb4', // 119
      'd4:6 r d5 c5 bb4:12 c5:6 d5', // 120
      'eb5:12 f5:6 g5 a5:12 f5:6 eb5', // 121
      'd5:3 eb5 d5 c5 bb4 c5 bb4 a4 g4 c5 bb4 a4 g4 a4 g4 f#4', // 122
      'g4:3 f4 e4 d4 c#4:6 e4 f4:3 g4 a4 b4 c#5 d5 e5 f5', // 123
      'g5:6 f5:3 e5 d5:6 c#5 d5 e5 f5 g5', // 124
      'a5:6 c#5 d5 e5 f5 e5 f5 d5', // 125
      'e5:6 d5 d5 c#5 d5 f5 e5:12', // 126
      'bb4+d5:24 r:1.5 f5 g5 a5 bb5 r:6 c5:1.5 d5 eb5 f5 r:4.5', // 127
      'r:1.5 a4 bb4 c5 d5 r:6 g4:1.5 a4 bb4 c5 r:6 f4:1.5 g4 a4 bb4 r:6 c4:1.5 d4 eb4 f4 r:4.5', // 128
      'r:1.5 a3 bb3 c4 d4 r:6 bb3:1.5 c4 d4 eb4 r:6 c4:1.5 d4 e4 f#4 r:6 f#4:1.5 g4 a4 bb4:6', // 129
      'bb4+e5:36 d5:12~', // 130
      'd5:24 r', // 131
      'r:18 b4+d5:6 c5:24~', // 132
      'c5:24 r:1.5 g4 f4 g4 e4 r:6 a4:1.5 g4 a4 f4 r:4.5', // 133
      'r:1.5 b4 a4 b4 g4 r:6 c5:1.5 b4 c5 r d5 c5 d5 r e5 d5 e5 r f5 e5 f5 r g5 f5 g5 e5 r:4.5', // 134
      'r:1.5 d5 c5 d5 b4 r:6 c5:1.5 b4 c5 a4 r:6 b4:1.5 a4 b4 r a4 g4 a4 r g#4 f#4 g#4 e4 r:4.5', // 135
      'r:1.5 d4 c4 b3 r e4 d4 c4 r f4 e4 d4 r g4 f4 e4 r a4 g4 f4 r g4 a4 b4 c5:12', // 136
      'c#5:6 r c#5 c#5 d5 r d5 d5', // 137
      'b4:6 r b4 b4 c5 r c5 c5', // 138
      'a4:6 r a4 a4 bb4 r bb4 bb4', // 139
      'bb4:6 r bb4 bb4 a4 r a4 a4~', // 140
      'a4:12 g4:24 f4:12', // 141
      'e4:24 d4~', // 142
      'd4:48', // 143
    ] },
    { name: 'Rechte Hand, Oberstimme (b)', manual: 1, manualFrom: ECHO, from: 18, bars: [
      'e4:12 r:36', // 18
      ...rests(3), // 19–21
      'e5:24 r', // 22
      ...rests(106), // 23–128
      'r:43.5 c5:1.5 d5 g4', // 129
      'r:36 a4:12', // 130
      'b4:24 r', // 131
      'r:24 a4:18 g4:3 f4', // 132
    ] },
    { name: 'Rechte Hand, 2. Stimme', manual: 1, manualFrom: ECHO, from: 1, bars: [
      'a4:6{m:g4} r:1.5 g4:0.75 f4 e4 d4 c#4:1.5 d4:3 r:33', // 1
      'r:48', // 2
      'r:12 a3 r:24', // 3
      ...rests(6), // 4–9
      'r:36 bb4:12~', // 10
      'bb4:13.5 a4:1.5 g4 f4 e4 d4 c#4 b3 c#4:3 a3 c#4 e4:1.5 g4 f4:9{t:g4} e4:3', // 11
      'd4:12 r:36', // 12
      ...rests(5), // 13–17
      'c#4:12 r:36', // 18
      'r:18 d5:3 r a4 r bb4 r e4:6 d5:1.5 r:4.5', // 19
      'c5:1.5 r:4.5 bb4:1.5 r:4.5 a4:1.5 c#5 r:3 d5 r a4 r bb4 r e4:6 b3+d4', // 20
      'a4:12 r:36', // 21
      'bb4:24 r', // 22
      ...rests(4), // 23–26
      'r:24 c#4+e4:12 d4+f4', // 27
      'd4+g4:12 r c#4+e4 r', // 28
      'r:21 e4:3 d4:6 d4:12 c#4:6', // 29
      ...rests(17), // 30–46
      'r:27 a4:3 g4 a4 e4 g4 f4 e4', // 47
      'f4:12 d4 a3:3 a4 g4 a4 c#4 g4 f4 e4', // 48
      'f4:12 e4 d4:6 a4:12 g4:6~', // 49
      'g4:12 f#4 f4 eb4~', // 50
      'eb4:6 d4 f#4 c5:12 bb4:3 a4 bb4:6 bb4', // 51
      'a4:12 d5:6 c5 bb4 a4 bb4 f#4', // 52
      'g4:6 f#4 g4 a4 bb4 a4 bb4 f#4', // 53
      'g4:3 bb4 a4 bb4 g4 a4 f4 g4 e4 c5 bb4 c5 a4 bb4 g4 a4', // 54
      'f4:3 d5 c5 d5 bb4 c5 a4 bb4 g4 e5 d5 e5 c5 d5 bb4 c5', // 55
      'a4:6 f4 bb4:3 a4 g4 f4 g4 bb4 g4 f4 e4 g4 e4 d4', // 56
      'c4:3 d4 e4 f4 g4:6 e4 f4:12 r', // 57
      ...rests(2), // 58–59
      'bb3:6 r:18 c4:6 r:18', // 60
      'd4:6 r:18 e4:6 r:18', // 61
      'f4:6 r c5 r f4 r c5 r', // 62
      'e4:6 r c5 r e4 r c5 r', // 63
      'f4:6 r c5 r f4 r c5 r', // 64
      'e4:6 r c5 r e4 r c5 r', // 65
      'd4:6 r:42', // 66
      ...rests(5), // 67–71
      'r:24 d5:6 a4 g4 f#4', // 72
      'g4:6 r:42', // 73
      ...rests(26), // 74–99
      'r:15 bb4:3 a4 g4 a4:12 f#4', // 100
      'g4:3 f4 eb4 d4 c#4:6 e4 f4 g4 r d5~', // 101
      'd5:12 c#5 a4:3 bb4 g4 a4 f4:6 a4', // 102
      'g4:6 a4 g4 f4 g4 f4 e4 a4', // 103
      'bb4:6 a4 g4 f4 a4 e5 d5 a4', // 104
      'g4:6 g4 a4 f4 r:24', // 105
      ...rests(14), // 106–119
      'r:12 g4:6 f#4 g4:12 g4:6 b4', // 120
      'c5:12 c5:6 e5 f5:12 bb4:6 a4', // 121
      'bb4:6 r:42', // 122
      ...rests(3), // 123–125
      'r:6 a4 bb4 a4 a4 d5 d5 c5', // 126
      'f4:24 r:7.5 a4:1.5 bb4 c5 d5 r:6 f4:1.5 g4 a4', // 127
      'bb4:1.5 r:6 a4:1.5 g4 f4 eb4 r:6 g4:1.5 f4 eb4 d4 r:6 a3:1.5 bb3 c4 d4 r:6 f3:1.5 g3 a3', // 128
      'bb3:1.5 r:6 c4:1.5 bb3 a3 g3 r:6 d4:1.5 c4 bb3 a3 r:6 eb4:1.5 d4 c4 bb3 r:10.5', // 129
      'e4+g4:36 f4:12', // 130
      'd4+f4:24 r', // 131
      'r:18 e4+g#4:6 e4:24', // 132
      'e4:24 r:7.5 e4:1.5 d4 e4 c4 r:6 f4:1.5 e4 f4', // 133
      'd4:1.5 r:6 g4:1.5 f4 g4 e4 r:4.5 a4:1.5 r:4.5 b4:1.5 r:4.5 c5:1.5 r:4.5 d5:1.5 r:6 c5:1.5 b4 c5', // 134
      'a4:1.5 r:6 g#4:1.5 f#4 g#4 e4 r:6 f4:1.5 e4 f4 d4 r:4.5 c4:1.5 r:4.5 b3:1.5 r:6 c4:1.5 b3 a3', // 135
      'g#3:1.5 r:4.5 a3:1.5 r:4.5 b3:1.5 r:4.5 c4:1.5 r:4.5 d4:1.5 r:4.5 e4:1.5 r:10.5 c4+e4+g4:6', // 136
      'e4+a4:6 a3:1.5 c#4 e4 a4 r:6 e4+a4 f4+a4 a3:1.5 d4 f4 a4 r:6 f4+a4', // 137
      'd4+g4:6 g3:1.5 b3 d4 g4 r:6 d4+g4 e4+g4 g3:1.5 c4 e4 g4 r:6 e4+g4', // 138
      'c4+f4:6 f3:1.5 a3 c4 f4 r:6 c4+f4 d4+f4 f3:1.5 bb3 d4 f4 r:6 d4+f4', // 139
      'e4+g4:6 e3:1.5 g3 bb3 c#4 r:6 c#4+e4+g4 d4+f#4 d3:1.5 a3 d4 f#4 r:6 d4+f#4', // 140
      'bb3+d4:24 c#4+e4:12 d4~', // 141
      'd4:12 c4:24 bb3:12', // 142
      'a3:48', // 143
    ] },
    { name: 'Linke Hand (a)', manual: 1, manualFrom: ECHO, from: 1, bars: [
      'r:24 a3:6{m:g3} r:1.5 e3 f3 c#3 d3:3 r:9', // 1
      'a3:6{m:g3} r:1.5 g3:0.75 f3 e3 d3 c#3:1.5 d3:3 r:21 g3:12~', // 2
      'g3:15 e3:3 f#3:6 r:21 c#3:3', // 3
      'd3:2 e3 c#3 d3 e3 c#3 d3 e3 c#3 d3:3 e3 f3:2 g3 e3 f3 g3 e3 f3 g3 e3 f3:3 g3', // 4
      'a3:2 bb3 g3 a3 bb3 g3 a3 bb3 g3 a3:3 r:24 c#4:3', // 5
      'd4:2 e4 c#4 d4 e4 c#4 d4 e4 c#4 d4:3 e4 f4:2 g4 e4 f4 g4 e4 f4 g4 e4 f4:3 g4', // 6
      'a4:2 bb4 g4 a4 bb4 g4 a4 bb4 g4 a4:3 r:24 a4:3', // 7
      'g4:2 bb4 e4 g4 bb4 e4 f4 a4 d4 f4 a4 d4 e4 g4 c4 e4 g4 c4 d4 f4 bb3 d4 f4 bb3', // 8
      'c4:2 e4 a3 c4 e4 a3 bb3 d4 g3 bb3 d4 g3 a3 c4 f3 a3 c4 f3 g3 bb3 e3 g3 bb3 e3', // 9
      'f3:2 a3 d3 f3 a3 d3 e3 g3 c#3 e3 g3 c#3 r:12 c#3+e3~', // 10
      'c#3+e3:12 r:36', // 11
      'd3:12 r:13.5 a4:3 a4 a4 a4 a4 a4 a4 a4:1.5', // 12
      'r:1.5 a4:3 a4 a4 a4 a4 a4 a4 a4 a4 a4 a4 a4 a4 a4 a4 a4:1.5', // 13
      'r:1.5 a4:3 a4 a4 a4 a4 a4 a4 a4 a4 a4 a4 a4 a4 a4 a4 a4:1.5', // 14
      'r:1.5 a4:3 a4 a4 a4 a4 a4 a4 a4 a4 a4 a4 a4 a4 a4 a4 a4:1.5', // 15
      'r:6 d4:1.5 r:4.5 c4:1.5 r:4.5 bb3:1.5 r:4.5 a3:1.5 c#4 r:3 d4 r a3 r bb3 r', // 16
      'c#4:6 d4:1.5 r:4.5 c4:1.5 r:4.5 bb3:1.5 r:4.5 a3:1.5 c#4 r:3 d4 r a3 r bb3 r', // 17
      'e3:12 r:36', // 18
      ...rests(2), // 19–20
      'e4:12 r:36', // 21
      'e4:26 g4:2 e4 c#4 e4 c#4 e4 g4 e4 c#4 e4 c#4', // 22
      'e4:2 g4 e4 c#4 e4 c#4 e4 g4 e4 c#4 e4 c#4 bb3 c#4 bb3 g3 bb3 g3 bb3 c#4 bb3 g3 bb3 g3', // 23
      'bb3:2 c#4 bb3 g3 bb3 g3 bb3 c#4 bb3 g3 bb3 g3 e3 g3 e3 c#3 e3 c#3 e3 g3 e3 c#3 e3 c#3', // 24
      'e3:2 g3 e3 c#3 e3 c#3 e3 g3 e3 c#3 e3 c#3 e3 g3 e3 g3 bb3 g3 e3 g3 e3 g3 bb3 g3', // 25
      'e3:2 g3 e3 g3 bb3 g3 e3 g3 e3 g3 bb3 g3 e3 g3 e3 g3 e3 g3 bb3 c#4 bb3 c#4 bb3 c#4', // 26
      'e4:2 c#4 e4 c#4 e4 c#4 e4 c#4 e4 c#4 e4 c#4 a3:12 a3', // 27
      'r:48', // 28
      'r:21 a3:3 a3:6 a3:15 g3:3~', // 29
      'g3:6 f3:3 e3 f3:12 r:3 a4 g4 a4 f4 a4 e4 a4', // 30
      'd4:3 a4 c#4 a4 d4 a4 e4 a4 f4 a4 a3 a4 b3 a4 c#4 a4', // 31
      'd4:3 a4 c#4 a4 d4 a4 e4 a4 f4:6 f#4 g4 c4', // 32
      'bb3:6 a3 bb3 c4 d4 f#3 g3 a3', // 33
      'bb3:6 a3 bb3 f#3 g3:3 g4 g3 g4 d4 g4 d4 g4', // 34
      'c4:3 eb4 c4 eb4 c4 eb4 c4 eb4 c4 f4 c4 f4 c4 f4 c4 f4', // 35
      'bb3:3 d4 bb3 d4 bb3 d4 bb3 d4 bb3 e4 bb3 e4 bb3 e4 bb3 e4', // 36
      'a3:3 c#4 a3 c#4 a3 c#4 a3 c#4 f3 d4 f3 d4 f3 d4 f3 d4', // 37
      'e3:3 bb3 e3 bb3 e3 bb3 e3 bb3 d3 a3 d3 a3 d3 a3 d3 a3', // 38
      'e3:3 g3 e3 g3 e3 g3 e3 g3 f3:6 e3 d3 g3', // 39
      'f3:6 e3 f3 c#3 d3 c#3 d3 e3', // 40
      'f3:6 e3 f3 c#3 d3:12 f3', // 41
      'g3:12 r c3 e3', // 42
      'f3:12 r bb2 d3', // 43
      'e3:12 r a2 c#3', // 44
      'd3:12 r:6 f3 bb3 bb3 a3 a3', // 45
      'g3:12 r:6 a3 bb3 bb3 a3 a3', // 46
      'g#3:12 r:36', // 47
      'r:48', // 48
      'r:3 d4 c#4 d4 a3 a3 g3 a3 f#3 d4 c#4 d4 g3 f4 eb4 d4', // 49
      'c#4:3 e4 a3 c#4 d3 eb4 d4 c4 b3 d4 g3 b3 c3 d4 c4 bb3', // 50
      'a3:3 c4 f#3 a3 d3 c4 bb3 a3 bb3 a4 g4 f#4 g4 bb3 a3 g3', // 51
      'd4:12 r:6 d4 d4 d4 d4 c4', // 52
      'bb3:6 d4 d4 c4 bb3 d4 d4 c4', // 53
      'bb3:12 r:36', // 54
      ...rests(2), // 55–56
      'r:27 c4:3 bb3 c4 a3 c4 g3 c4', // 57
      'f3:3 c4 e3 c4 f3 c4 g3 c4 a3 c4 c3 c4 d3 c4 e3 c4', // 58
      'f3:3 c4 e3 c4 f3 c4 g3 c4 a3:12 r', // 59
      ...rests(10), // 60–69
      'r:24 a4:6 c#5 d5 g4', // 70
      'f4:6 a4 b4 c#5 d5 c#5 d5 e5', // 71
      'f5:6 e5 f5 c#5 r:3 f#4 e4 f#4 r d4 c4 d4', // 72
      'bb3:3 c4 bb3 a3 g3 f3 e3 d3 c#3 a2 c#3 e3 g3 bb3 g3 e3', // 73
      'c#3:3 a2 c#3 e3 g3 bb3 g3 e3 d3 a2 d3 f3 a3 d4 a3 f3', // 74
      'd3:3 a2 d3 f3 a3 d4 a3 f3 c#3 a2 c#3 e3 g3 bb3 g3 e3', // 75
      'c#3:3 a2 c#3 e3 g3 bb3 g3 e3 d3 a2 d3 f3 a3 d4 a3 f3', // 76
      'd3:3 a2 d3 f3 a3 d4 a3 f3 e3 c#3 e3 g3 bb3 c#4 bb3 g3', // 77
      'e3:3 c#3 e3 g3 bb3 c#4 bb3 g3 f3 d3 f3 a3 d4 f4 d4 a3', // 78
      'f3:3 d3 f3 a3 d4 f4 d4 a3 e3 c#3 e3 g3 bb3 c#4 bb3 g3', // 79
      'e3:3 c#3 e3 g3 bb3 c#4 bb3 g3 f3 d3 f3 a3 d4 f4 d4 a3', // 80
      'f3:3 d3 f3 a3 d4 f4 d4 a3 g3 e3 g3 bb3 c#4 e4 c#4 bb3', // 81
      'g3:3 e3 g3 bb3 c#4 e4 c#4 bb3 a3 f3 a3 c#4 d4 f4 d4 a3', // 82
      'bb3:3 d4 bb3 g3 f3 a3 f3 d3 a2 d3 a2 f2 d2 d3 c#3 b2', // 83
      'r:3 bb3 a3 g3 r g3 f3 e3 r bb3 a3 g3 r g3 f3 e3', // 84
      'd3:3 e3:1.5 f3 g3 a3 b3 c#4 d4:3 r:9 a3:3 b3:1.5 c#4 d4 e4 f4 g4 a4:3 g4 f4 e4', // 85
      'f4:6 r:9 eb4:3 d4 c4 bb3:6 b3 c4 g4', // 86
      'g4:48~{t:ab4}', // 87
      'g4:27 g4:3 f4 g4 eb4 g4 d4 g4', // 88
      'c4:3 g4 b3 g4 c4 g4 d4 g4 eb4 g4 g3 g4 a3 g4 b3 g4', // 89
      'c4:3 g4 b3 g4 c4 g4 d4 d4 eb4:6 d4 g4:3 ab4 f4 g4', // 90
      'eb4:6 c4 f4:3 g4 eb4 f4 d4:6 bb3 eb4:3 f4 d4 eb4', // 91
      'c4:6 f#4 g4:3 a4 f4 g4 eb4 g4 f#4 g4 a4 g4 f#4 e4', // 92
      'r:3 d4 c4 d4 bb3 d4 a3 d4 g3 d4 f#3 d4 g3 d4 a3 d4', // 93
      'bb3:3 d4 d3 d4 e3 d4 f#3 d4 g3 d4 f#3 d4 g3 d4 a3 d4', // 94
      'bb3:6 a3 g3:24 f#3:12', // 95
      'g3:6 a3 bb3:3 a3 g3 f3 eb3:6 eb4 d4:12', // 96
      'c4:6 d4 eb4:3 f4 d4 eb4 c4 eb4 d4 f4 g4 f4 eb4 f4', // 97
      'd4:3 bb3 eb4 d4 c#4 a3 d4 c4 b3 g3 c4 bb3 a3 f3 bb3 d4', // 98
      'c4:3 d4 c4 bb3 a3 c4 bb3 a3 g3 c4 bb3 a3 bb3 c4 bb3 a3', // 99
      'g3:3 a3 f3 g3 e3:12 r:3 eb4 d4 c4 d4 c4 bb3 a3', // 100
      'g3:12 a3:3 bb3 a3 g3 f3 g3 e3 a3 a4 g4 a4 f4', // 101
      'g4:3 a4 g4 a4 bb4 a4 g4 a4 f4 g4 e4 f4 d4 c4 bb3 a3', // 102
      'bb3:3 a3 g3 f3 e3 f3 e3 d3 c#3 a2 d3 a2 e3 a2 f3 a2', // 103
      'g3:3 a2 f3 a2 e3 a2 d3 a2 c#3 a3 a2 a3 d3 a3 f3 d4', // 104
      'f3:3 d4 e3 c#4 f3 d4 d3 d4 e4 a4 g4 a4 f4 a4 e4 a4', // 105
      'd4:3 a4 c#4 a4 d4 a4 e4 a4 f4 a4 a3 a4 b3 a4 c#4 a4', // 106
      'd4:3 a4 c#4 a4 d4 a4 e4 a4 f4:6 e4 d4 g4', // 107
      'f4:6 e4 f4 c#4 d4 c#4 d4 b3', // 108
      'c#4:6 g4 f4 d4 c#4:12 r', // 109
      'r:48', // 110
      'r:27 g4:3 f4 e4 f4 c#4 d4:6~', // 111
      'd4:12 c#4 d4:3 a4 b4 c#5 d5:6 c5', // 112
      'f4:18 eb4:9 c4:3 a3 f3 a3 c4 eb4 c4', // 113
      'd4:3 bb3 g3 d3 g3 bb3 d4 g4 c4 d4 bb3 c4 a3 g3 f#3 e3', // 114
      'f#3:3 d3 f#3 g3 a3 d4 a3 g3 f#3 d3 f#3 g3 a3 d4 a3 f#3', // 115
      'g3:3 d3 g3 a3 bb3 d4 bb3 a3 g3 d3 g3 a3 bb3 d4 c4 bb3', // 116
      'a3:3 f#3 a3 bb3 r:12 a3:3 f#3 a3 bb3 r:12', // 117
      'a3:3 bb3 d4 f#4 r:12 bb3:3 g3 bb3 d4 r:12', // 118
      'c4:3 a3 c4 eb4 r:12 c4:3 a3 c4 eb4 r:12', // 119
      'f#3:6 r g3 a3 bb3:12 eb4:6 b3', // 120
      'g3:12 c4:6 bb3 a3:12 bb3:6 c4', // 121
      'd4:3 g4 f4 eb4 d4 eb4 d4 c4 bb3 eb4 d4 c4 bb3 c4 bb3 a3', // 122
      'bb3:3 a3 g3 f3 e3:6 g3 a3:3 b3 c#4 d4 e4 f4 g4 a4', // 123
      'bb4:6 a4:3 g4 f4 a4 e4 a4 d4 a4 c#4 a4 d4 a4 e4 a4', // 124
      'f4:3 a4 a3 a4 b3 a4 c#4 a4 d4 a4 c#4 a4 d4 a4 b3 a4', // 125
      'c#4:6 d4 g4 e4 f4 a4 bb4 a4', // 126
      'bb3+d4:24 r', // 127
      ...rests(2), // 128–129
      'c#4:36 d4:12', // 130
      'b3:24 r', // 131
      'r:18 g#3+b3:6 c4:24~', // 132
      'c4:24 r', // 133
      ...rests(2), // 134–135
      'r:42 g3:6', // 136
      'a3:6 r:12 a3:6 a3 r:12 a3:6', // 137
      'b3:6 r:12 g3:6 g3 r:12 g3:6', // 138
      'a3:6 r:12 f3:6 f3 r:12 f3:6', // 139
      'e3:6 r:12 e3:6 f#3 r:12 f#3:6', // 140
      'g3:24 bb3:12 a3', // 141
      'a3:24 f3:12 g3', // 142
      'f3:48', // 143
    ] },
    { name: 'Linke Hand (b)', manual: 1, manualFrom: ECHO, from: 2, bars: [
      'r:36 c#3+e3:12~', // 2
      'c#3+e3:12 r:36', // 3
      ...rests(18), // 4–21
      'g4:24 r', // 22
      ...rests(7), // 23–29
      'd3+a3:24 r', // 30
      ...rests(101), // 31–131
      'r:24 a3', // 132
      'g3:24 r', // 133
    ] },
    { name: 'Linke Hand, 2. Stimme', manual: 1, manualFrom: ECHO, from: 2, bars: [
      'a2:6{m:g2} r:1.5 g2:0.75 f2 e2 d2 c#2:1.5 d2:3 r:33', // 2
      'r:12 d3 r:24', // 3
      ...rests(6), // 4–9
      'r:36 g3+bb3:12~', // 10
      'g3+bb3:12 r:36', // 11
      ...rests(5), // 12–16
      'e3:6 r:42', // 17
      ...rests(3), // 18–20
      'a3:12 r:36', // 21
      'c#4:24 r', // 22
      ...rests(16), // 23–38
      'r:24 a3:6 a3 a3 a3', // 39
      'a3:6 a3 a3 a3 a3 a3 a3 a3', // 40
      'a3:6 a3 a3 a3 a3:12 d4', // 41
      'd4:12 r c4 c4', // 42
      'c4:12 r bb3 bb3', // 43
      'bb3:12 r a3 a3', // 44
      'a3:12 r:6 d4 c#4 c#4 d4 d4', // 45
      'e4:12 r:6 d4 c#4 c#4 d4 d4', // 46
      'e4:12 r:36', // 47
      ...rests(24), // 48–71
      'r:15 a4:3 g4 a4 r:24', // 72
      ...rests(11), // 73–83
      'c#3:3 r:9 f3:3 r:9 d3:3 r:9 f3:3 r:9', // 84
      ...rests(15), // 85–99
      'r:24 f#3:12 d3', // 100
      'g3:12 r:24 d3:12', // 101
      ...rests(3), // 102–104
      'r:24 a3~', // 105
      'a3:48~', // 106
      'a3:48~', // 107
      'a3:48~', // 108
      'a3:36 r:12', // 109
      ...rests(17), // 110–126
      'f3:24 r', // 127
      ...rests(4), // 128–131
      'r:18 e3:6 e3:24~', // 132
      'e3:24 r', // 133
    ] },
    { name: 'Pedal', manual: 4, from: 2, bars: [
      'r:24 d2~', // 2
      'd2:24 r', // 3
      ...rests(6), // 4–9
      'r:24 d2~', // 10
      'd2:12 r:36', // 11
      'd2:12 r:36', // 12
      ...rests(3), // 13–15
      'r:30 d3:6 c3 bb2', // 16
      'a2:6 r:24 d3:6 c3 bb2', // 17
      'a2:12 r:36', // 18
      'r:18 d3:6 c3 bb2 a2 r', // 19
      'r:18 d3:6 c3 bb2 a2 g#2', // 20
      'g2:12 r:36', // 21
      'g3:24 r', // 22
      ...rests(4), // 23–26
      'r:24 g3:12 f3', // 27
      'bb3:18 a3:3 g3 a3:9 e3:3 f3 d3 e3 c#3', // 28
      'd3:3 b2 c#3 a2 bb2 g#2 a2 g3 f3:6 d3 a2:12', // 29
      'd2:24 r', // 30
      ...rests(21), // 31–51
      'r:3 d3 c3 d3 bb2 d3 a2 d3 g2 d3 f#2 d3 g2 d3 a2 d3', // 52
      'bb2:3 d3 d2 d3 e2 d3 f#2 d3 g2 d3 f#2 d3 g2 d3 a2 d3', // 53
      'bb2:12 r:6 b2 c3:12 r:6 c#3', // 54
      'd3:12 r:6 d3 e3:12 r:6 e3', // 55
      'f3:6 a2 bb2 d3 g2:12 r:6 bb2~', // 56
      'bb2:6 a2 g2 c3 f2:12 r', // 57
      ...rests(28), // 58–85
      'r:27 g3:3 f3 g3 eb3 g3 d3 g3', // 86
      'c3:3 g3 b2 g3 c3 g3 d3 g3 eb3 g3 g2 g3 a2 g3 b2 g3', // 87
      'c3:3 g3 b2 g3 c3 g3 d3 g3 eb3:6 d3 c3 b2', // 88
      'c3:6 d3 eb3 f3 g3 b2 c3 d3', // 89
      'eb3:6 d3 eb3 f3 g3 b2 c3 d3', // 90
      'eb3:6 a2 bb2 c3 d3 g2 a2 bb2', // 91
      'c3:6 d3 g3 d3 eb3 bb2 a2 c3', // 92
      'd3:48~', // 93
      'd3:48~', // 94
      'd3:12 r:6 g2 c3 a2 d3 d2', // 95
      'g2:12 r:6 g2 c3:18 b2:6', // 96
      'c3:12 r:36', // 97
      ...rests(11), // 98–108
      'r:27 a3:3 g3 a3 f3 a3 e3 a3', // 109
      'd3:3 a3 c#3 a3 d3 a3 e3 a3 f3 a3 a2 a3 b2 a3 c#3 a3', // 110
      'd3:3 a3 c#3 a3 d3 a3 e3 a3 f3:12 r:6 f3', // 111
      'g3:6 e3 a3 a2 d3:12 r:6 a2', // 112
      'bb2:6 g2 c3 c2 f2:12 r:6 a2', // 113
      'bb2:12 r:6 bb2 c3:12 r:6 a2', // 114
      'd3:12 r d3 r', // 115
      'd3:12 r d3 r', // 116
      'd3:12 r d3 r', // 117
      'd3:12 r d3 r', // 118
      'd3:12 r d3 r', // 119
      'r:3 d3 c3 d3 bb2 d3 a2 d3 g2 g3 f3 g3 eb3 g3 d3 g3', // 120
      'c3:3 c3 bb2 c3 a2 c3 g2 c3 f2 f3 eb3 f3 d3 f3 c3 f3', // 121
      'bb2:6 eb3 f3 f2 g2 c3 d3 d2', // 122
      'g2:12 r:3 a2 g2 a2 f2:6 d2 a2:12', // 123
      'd2:48~', // 124
      'd2:24 r:18 d3:6', // 125
      'a2:6 f2 g2 a2 f2 d2 g2 a2', // 126
      'bb2:24 r', // 127
      ...rests(2), // 128–129
      'c#3:24 f3:18 d3:6', // 130
      'g#2:24 r:3 g#3 b3 f3 g#3 d3 f3 b2', // 131
      'd3:3 g#2 a2:6 e2:36~', // 132
      'e2:24 r', // 133
      ...rests(2), // 134–135
      'r:42 e3:6', // 136
      'g3:6 r:12 g3:6 f3 r:12 f3:6', // 137
      'f3:6 r:12 f3:6 e3 r:12 e3:6', // 138
      'e3:6 r:12 e3:6 d3 r:12 d3:6', // 139
      'c#3:6 r:12 c#3:6 c3 r:12 c3:6', // 140
      'g2:12 bb2 e2 f2', // 141
      'a2:24 bb2:12 g2', // 142
      'd2+d3:48', // 143
    ] },
    // </generated-voices>
  ],
};

/** The built-in pieces, in menu order. */
/**
 * The interpretation 'gemessen' of BWV 565 as an override of the hand-written fields: measured
 * Toccata (MEASURED_565) up to `end`, from there the hand-written data carried over (TRANSFER_565).
 */
function measuredInterpretation(def, meas, tr) {
  // (the compiler's posKey / cmpPos are defined further down, after this runs at load time)
  const posKey = (k) => { const s = String(k).split(':'); return [+s[0], s.length > 1 ? +s[1] : 0]; };
  const cmpPos = (a, b) => a[0] - b[0] || a[1] - b[1];
  const endPos = posKey(meas.end);
  const after = (k) => cmpPos(posKey(k), endPos) >= 0;
  const codaPos = posKey(tr.codaFrom);
  const oldMarks = (def.marks || []).map((m) => ({ ...m, pos: [m.bar, m.at || 0] })).sort((a, b) => cmpPos(a.pos, b.pos));
  const markOf = (pos) => { let cur = null; for (const m of oldMarks) if (cmpPos(m.pos, pos) <= 0) cur = m; return cur; };
  const factorOf = (m) => (m.bpm < tr.slowBelow ? tr.slow : cmpPos(m.pos, codaPos) >= 0 ? tr.fast : tr.fugue);
  const r1 = (x) => Math.round(x * 10) / 10;
  const marks = [...meas.marks.map((m) => ({ ...m }))];
  for (const m of oldMarks) if (cmpPos(m.pos, endPos) >= 0) { const { pos, ...rest } = m; marks.push({ ...rest, bpm: r1(m.bpm * factorOf(m).tempo) }); }
  const tempo = { ...meas.tempo };
  for (const [k, v] of Object.entries(def.tempo || {})) {
    if (!after(k)) continue;
    const m = markOf(posKey(k)); const f = factorOf(m);
    const map = (x) => r1(Math.max(8, m.bpm * f.tempo + (x - m.bpm) * f.tempo * f.depth));
    tempo[k] = Array.isArray(v) ? v.map(map) : map(v);
  }
  const pick = (obj) => Object.fromEntries(Object.entries(obj || {}).filter(([k]) => after(k)));
  return {
    marks, tempo, tempoMax: 400,
    // the measured final chord of the Toccata already contains its fermata: no hand-written hold at its end
    holds: { ...meas.holds, ...Object.fromEntries(Object.entries(pick(def.holds)).filter(([k]) => cmpPos(posKey(k), endPos) !== 0)) },
    breaths: pick(def.breaths),
    entries: (def.entries || []).filter((e) => after(e.at)),
    agogic: (def.agogic || []).filter((g) => after(g.from)),
    landmarks: meas.landmarks,
  };
}
BWV565.defaultInterpretation = 'gemessen';
BWV565.interpretations = {
  gemessen: { label: 'Gemessen (nach Aufnahme)', ...measuredInterpretation(BWV565, MEASURED_565, TRANSFER_565) },
  bisher: { label: 'Bisherige' },
};

export const PIECES = [BWV565];

// ---------------------------------------------------------------------------
// Compiler
// ---------------------------------------------------------------------------
/** Performance options of compilePiece (the player's sliders). */
export const DEFAULT_OPTIONS = Object.freeze({ tempo: 1, freedom: 1, articulation: 1 });
export const OPTION_RANGE = Object.freeze({ tempo: [0.5, 1.3], freedom: [0, 1.5], articulation: [0, 2] });
/** default of the `interpretation` option (pieces without that interpretation use their own default) */
export const DEFAULT_INTERPRETATION = 'gemessen';
const clampTo = (x, [lo, hi], d) => (Number.isFinite(+x) && x !== null && x !== '' ? Math.min(hi, Math.max(lo, +x)) : d);
/** { tempo?, freedom?, articulation?, interpretation? } -> complete, clamped options */
export function normalizeOptions(o = {}) {
  o = o || {};
  return {
    tempo: clampTo(o.tempo, OPTION_RANGE.tempo, 1),
    freedom: clampTo(o.freedom, OPTION_RANGE.freedom, 1),
    articulation: clampTo(o.articulation, OPTION_RANGE.articulation, 1),
    interpretation: typeof o.interpretation === 'string' && /^[a-z]{1,32}$/.test(o.interpretation) ? o.interpretation : DEFAULT_INTERPRETATION,
  };
}
/** [{ id, label }] of a piece's interpretations (empty if it has only one) */
export const interpretationsOf = (def) => Object.entries(def.interpretations || {}).map(([id, v]) => ({ id, label: v.label || id }));
/** the piece definition with the chosen interpretation's fields applied (unknown id: the piece's default) */
export function resolveInterpretation(def, id) {
  if (!def.interpretations) return def;
  const key = def.interpretations[id] ? id : def.defaultInterpretation in def.interpretations ? def.defaultInterpretation : Object.keys(def.interpretations)[0];
  const { label, ...over } = def.interpretations[key];
  const out = { ...def, ...over, interpretation: key };
  delete out.interpretations;
  return out;
}

/** 'bar' | 'bar:at' -> [bar, at] */
const posKey = (k) => { const s = String(k).split(':'); return [+s[0], s.length > 1 ? +s[1] : 0]; };
const cmpPos = (a, b) => a[0] - b[0] || a[1] - b[1];
/** value of the last key at or before (bar, at) in a { 'bar' | 'bar:at': value } map */
const lastKeyAtOrBelow = (map, bar, dflt, at = 0) => {
  let v = dflt, best = null;
  for (const [k, x] of Object.entries(map || {})) { const p = posKey(k); if (cmpPos(p, [bar, at]) <= 0 && (!best || cmpPos(p, best) > 0)) { best = p; v = x; } }
  return v;
};
const voiceBar = (v, bar) => { const i = bar - (v.from || 1); return i >= 0 && i < v.bars.length ? v.bars[i] : null; };
const keyOf = (bar, at) => { const a = Math.round(at * 1000) / 1000; return a ? `${bar}:${a}` : `${bar}`; };
const rk = (x) => Math.round(x * 1000); // map key for positions (units are multiples of 0.75)

/**
 * Expressive timing (def.expression.ranges, optional): inside the given bar ranges every phrase — a
 * stretch of music bounded by silence in all voices — gets a generic tempo arch (hesitant start,
 * gathering, broadening end). Phrases that already contain an explicit tempo key are left alone.
 * Returns a NEW tempo map (def is not touched).
 */
function expressionTempo(def) {
  const tempo = { ...(def.tempo || {}) };
  const ex = def.expression;
  if (!ex || !ex.ranges || !ex.ranges.length) return tempo;
  const M = def.meter, abs = (bar, at) => (bar - 1) * M + at;
  const keys = Object.entries(tempo).map(([k, v]) => { const [b, a] = posKey(k); return { p: abs(b, a), v }; }).sort((x, y) => x.p - y.p);
  const baseAt = (p) => { let v = def.bpm; for (const k of keys) { if (k.p <= p + 1e-9) v = k.v; else break; } return v; };
  const notes = writtenNotes(def).map((n) => ({ a: abs(n.bar, n.at), b: abs(n.bar, n.at) + n.dur })).sort((x, y) => x.a - y.a);
  const phrases = []; let cur = null;
  for (const n of notes) { if (cur && n.a <= cur.b + 0.5) cur.b = Math.max(cur.b, n.b); else { cur = { a: n.a, b: n.b }; phrases.push(cur); } }
  const key = (p) => { const bar = Math.floor(p / M) + 1; return keyOf(bar, p - (bar - 1) * M); };
  const d = ex.depth ?? 1;
  for (const ph of phrases) {
    const len = ph.b - ph.a, bar = Math.floor(ph.a / M) + 1;
    if (!ex.ranges.some(([f, t]) => bar >= f && bar <= t)) continue;
    if (len < 10 || len > 4 * M) continue;
    if (keys.some((k) => k.p > ph.a - 1e-9 && k.p <= ph.b + 1e-9)) continue; // explicitly shaped already
    const b = baseAt(ph.a); if (Array.isArray(b)) continue;
    const lo = b * (1 - 0.16 * d), hi = b * (1 + 0.05 * d), end = b * (1 - 0.34 * d);
    const p1 = Math.round((ph.a + len * 0.38) * 4) / 4, p2 = Math.round((ph.a + len * 0.76) * 4) / 4;
    tempo[key(ph.a)] = [lo, hi]; tempo[key(p1)] = [hi, b]; tempo[key(p2)] = [b, end]; tempo[key(ph.b)] = b;
  }
  return tempo;
}

/**
 * The performance plan for given options, WITHOUT mutating def:
 *   tempo  — def.tempo (+ generic arches) + one key per `marks` entry; every value v is pulled
 *            towards its marked section's base tempo by `freedom` (base + (v − base)·freedom) and
 *            scaled by `tempo`
 *   holds, breaths — seconds × freedom / tempo (entries add a breath + a first-note hold)
 *   agogic — depth × freedom
 */
function performancePlan(def, opts) {
  const { tempo: ts, freedom: f } = opts;
  const raw = expressionTempo(def);
  const marks = (def.marks || []).map((m) => ({ ...m, pos: [m.bar, m.at || 0] })).sort((a, b) => cmpPos(a.pos, b.pos));
  for (const m of marks) { const k = keyOf(m.bar, m.at || 0); if (!(k in raw)) raw[k] = m.bpm; }
  const baseOf = (pos) => { let b = def.bpm; for (const m of marks) { if (cmpPos(m.pos, pos) <= 0) b = m.bpm; else break; } return b; };
  const map1 = (v, base) => Math.max(6, (base + (v - base) * f) * ts);
  const tempo = {};
  for (const [k, v] of Object.entries(raw)) { const base = baseOf(posKey(k)); tempo[k] = Array.isArray(v) ? v.map((x) => map1(x, base)) : map1(v, base); }
  const sc = f / ts;
  const add = (map, k, s) => { if (s > 0) map[k] = (map[k] || 0) + s * sc; };
  const holds = {}, breaths = {};
  for (const [k, s] of Object.entries(def.holds || {})) add(holds, k, s);
  for (const [k, s] of Object.entries(def.breaths || {})) add(breaths, k, s);
  for (const e of def.entries || []) {
    const [b, a] = posKey(e.at);
    if (e.breath) add(breaths, keyOf(b, a), e.breath);
    if (e.first) add(holds, keyOf(b, a + (e.len ?? 3)), e.first);
  }
  const agogic = (def.agogic || []).map((g) => ({ ...g, depth: (g.depth || 0) * f }));
  return { tempo, holds, breaths, agogic, marks, baseOf };
}

/**
 * Time map over played positions (units from the start of the performance).
 * Returns { plan, T(p) -> s, Tend(p) -> s (end time of a note ending at p: before a breath),
 *           posAt(s) -> p (inverse of T; inside a hold: its position), bpmAt(p), end }.
 */
function timeMap(def, perf) {
  const plan = [];
  let p = 0;
  for (const sec of def.form) for (let b = sec.from; b <= sec.to; b++) { plan.push({ bar: b, p0: p, section: sec, first: b === sec.from }); p += def.meter; }
  const end = p;
  const M = def.meter;
  const tempoKeys = Object.entries(perf.tempo).map(([k, v]) => ({ pos: posKey(k), v }));
  const holdKeys = Object.entries(perf.holds).map(([k, v]) => ({ pos: posKey(k), v }));
  const breathKeys = Object.entries(perf.breaths).map(([k, v]) => ({ pos: posKey(k), v }));
  const lastBar = plan.length ? plan[plan.length - 1].bar : 0;
  // tempo breakpoints
  const tempoAt = [];
  for (const pl of plan) {
    if (pl.first) { const v = lastKeyAtOrBelow(perf.tempo, pl.bar, def.bpm * 1); tempoAt.push({ p: pl.p0, v: Array.isArray(v) ? v[0] : v, first: true }); }
    for (const k of tempoKeys) if (k.pos[0] === pl.bar) tempoAt.push({ p: pl.p0 + k.pos[1], v: k.v });
  }
  tempoAt.sort((a, b) => a.p - b.p || (a.first ? -1 : 0) - (b.first ? -1 : 0));
  const uSec = def.unit * 60;
  const bpmAt = (x) => { // instantaneous bpm at x (ramps interpolated)
    let lo = 0, hi = tempoAt.length - 1, i = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (tempoAt[mid].p <= x) { i = mid; lo = mid + 1; } else hi = mid - 1; }
    if (i < 0) return def.bpm;
    const { p: p0, v } = tempoAt[i];
    if (!Array.isArray(v)) return v;
    let j = i + 1; while (j < tempoAt.length && tempoAt[j].p <= p0 + 1e-9) j++;
    const p1 = j < tempoAt.length ? tempoAt[j].p : end;
    return p1 > p0 ? v[0] + ((v[1] - v[0]) * Math.min(1, (x - p0) / (p1 - p0))) : v[0];
  };
  // holds, breaths (seconds at played positions)
  const holdAt = new Map(), breathAt = new Map(), posOf = new Map();
  const addAt = (map, x, s) => { if (!(s > 0)) return; map.set(rk(x), (map.get(rk(x)) || 0) + s); posOf.set(rk(x), x); };
  for (const pl of plan) {
    for (const k of holdKeys) if (k.pos[0] === pl.bar) addAt(holdAt, pl.p0 + k.pos[1], k.v);
    for (const k of breathKeys) if (k.pos[0] === pl.bar) { addAt(holdAt, pl.p0 + k.pos[1], k.v); addAt(breathAt, pl.p0 + k.pos[1], k.v); }
  }
  // a hold / breath written as the first position after the last bar ('144:0') belongs to the end
  for (const k of holdKeys) if (k.pos[0] === lastBar + 1 && k.pos[1] === 0) addAt(holdAt, end, k.v);
  // agogics: the first `len` units of every `every`-unit group are stretched by `depth`
  for (const g of perf.agogic) {
    if (!(g.depth > 0)) continue;
    const [fb, fa] = posKey(g.from), [tb, ta] = posKey(g.to);
    const a0 = (fb - 1) * M + fa, a1 = (tb - 1) * M + ta, every = g.every || 12, len = g.len ?? 3;
    for (const pl of plan) {
      const w0 = (pl.bar - 1) * M;
      for (let x = a0 + Math.ceil((w0 - a0) / every - 1e-9) * every; x < w0 + M && x < a1 - 1e-9; x += every) {
        if (x < a0 - 1e-9) continue;
        const pp = pl.p0 + (x - w0);
        addAt(holdAt, pp + len, g.depth * (uSec * len) / bpmAt(pp));
      }
    }
  }
  const positions = [...new Set([0, ...tempoAt.map((b) => b.p), ...[...holdAt.keys()].map((k) => posOf.get(k)), end].map((x) => Math.min(end, Math.max(0, x))))].sort((a, b) => a - b);
  const integ = (b0, b1, len, x) => { // seconds for x units into a segment of len units, bpm b0 -> b1
    if (x <= 0) return 0;
    if (Math.abs(b1 - b0) < 1e-9 || len <= 0) return (uSec * x) / b0;
    const k = (b1 - b0) / len;
    return (uSec / k) * Math.log((b0 + k * x) / b0);
  };
  const segs = [];
  let t = START;
  for (let i = 0; i < positions.length; i++) {
    const p0 = positions[i];
    const h = holdAt.get(rk(p0)) || 0;
    t += h;
    const p1 = i + 1 < positions.length ? positions[i + 1] : p0;
    const b0 = bpmAt(p0);
    const b1 = p1 > p0 ? bpmAt(p1 - 1e-6) : b0;
    segs.push({ p0, p1, b0, b1, t0: t, h });
    t += integ(b0, b1, p1 - p0, p1 - p0);
  }
  const segIdx = (x) => { let lo = 0, hi = segs.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (segs[mid].p0 <= x + 1e-9) lo = mid; else hi = mid - 1; } return lo; };
  const T = (x) => { const s = segs[segIdx(x)]; return s.t0 + integ(s.b0, s.b1, s.p1 - s.p0, Math.min(x, s.p1) - s.p0); };
  const Tend = (x) => T(x) - (breathAt.get(rk(x)) || 0);
  const posAt = (time) => {
    if (!(time > segs[0].t0)) return 0;
    let lo = 0, hi = segs.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (segs[mid].t0 - segs[mid].h <= time) lo = mid; else hi = mid - 1; }
    const s = segs[lo];
    if (time <= s.t0) return s.p0;
    const dt = time - s.t0, len = s.p1 - s.p0;
    let x;
    if (Math.abs(s.b1 - s.b0) < 1e-9 || len <= 0) x = (dt * s.b0) / uSec;
    else { const k = (s.b1 - s.b0) / len; x = (s.b0 / k) * (Math.exp((dt * k) / uSec) - 1); }
    return Math.min(end, s.p0 + Math.max(0, Math.min(len, x)));
  };
  return { plan, T, Tend, posAt, bpmAt, end };
}

/**
 * def -> { score, duration, sections, marks, timeAt, timeAtPos, positionAt, options, unisons } (score sorted by t).
 * opts (optional): { tempo: 0.5…1.3, freedom: 0…1.5, articulation: 0…2 }, see normalizeOptions.
 * The piece definition is never modified. Throws on syntax errors (caught by checkPiece).
 */
export function compilePiece(piece, options) {
  const opts = normalizeOptions(options);
  const def = resolveInterpretation(piece, opts.interpretation);
  if (def.interpretation) opts.interpretation = def.interpretation;
  const perf = performancePlan(def, opts);
  const ev = [];
  const { plan, T, Tend, posAt, end } = timeMap(def, perf);
  const M = def.meter;
  const planIdx = new Map(); plan.forEach((p, i) => { if (!planIdx.has(p.bar)) planIdx.set(p.bar, i); }); // first time each bar is played
  const timeAt = (bar, at = 0) => { const i = planIdx.get(bar); return i === undefined ? (bar === plan[plan.length - 1].bar + 1 && at === 0 ? T(plan.length * M) : NaN) : T(plan[i].p0 + at); };
  /** seconds -> { p (played units), bar, at } */
  const positionAt = (time) => {
    const p = posAt(time);
    const i = Math.max(0, Math.min(plan.length - 1, Math.floor(p / M + 1e-9)));
    return { p, bar: plan[i].bar, at: Math.round((p - plan[i].p0) * 1000) / 1000 };
  };
  const regEvent = (t, r) => { const reg = {}; if (r.on && r.on.length) reg.on = [...r.on]; if (r.off && r.off.length) reg.off = [...r.off]; if (r.swell) reg.swell = { ...r.swell }; ev.push({ t, dur: 0, reg }); };
  // registration changes
  for (let i = 0; i < plan.length; i++) {
    const p = plan[i];
    if (p.first && p.section.reg) regEvent(T(p.p0), p.section.reg);
    for (const c of def.changes || []) {
      if (c.bar !== p.bar) continue;
      const t = T(p.p0 + (c.at || 0));
      if (c.on || c.off || c.swell) regEvent(t, c);
      if (c.piston) ev.push({ t, dur: 0, piston: c.piston });
      if (c.ramp) {
        const { id, from, to, bars } = c.ramp;
        const t1 = T(Math.min(end, p.p0 + (c.at || 0) + bars * M));
        const steps = Math.max(1, Math.round(bars * 4));
        for (let k = 0; k <= steps; k++) regEvent(t + ((t1 - t) * k) / steps, { swell: { [id]: Math.round((from + ((to - from) * k) / steps) * 1000) / 1000 } });
      }
    }
  }
  // articulation: voice / range defaults, scaled by opts.articulation
  const artRanges = (def.articulation || []).map((r) => ({ ...r, a: posKey(r.from), b: posKey(r.to) }));
  const voiceMatches = (sel, v) => !sel || (sel === 'pedal' ? v.manual === 4 : sel === 'manuals' ? v.manual !== 4 : String(v.name).includes(sel));
  const orn = def.ornament || {};
  const MIN_DUR = 0.04;
  const arpPos = new Map((def.arpeggios || []).map((a) => [`${a.bar}:${a.at}`, a]));
  const arpGroups = new Map();
  for (const v of def.voices) {
    const ranges = artRanges.filter((r) => voiceMatches(r.voice, v));
    const dflt = { art: v.art ?? def.art ?? 0.97, maxGap: def.maxGap ?? Infinity, minGap: def.minGap ?? 0.025 };
    const artAt = (bar, at) => {
      let r = dflt;
      for (const x of ranges) if (cmpPos([bar, at], x.a) >= 0 && cmpPos([bar, at], x.b) < 0) r = { art: x.art ?? r.art, maxGap: x.maxGap ?? r.maxGap, minGap: x.minGap ?? r.minGap };
      return r;
    };
    let tied = new Map(); // midi -> open note
    const gapOf = (seg, n) => {
      if (n.stacc) return seg * 0.5;
      const a = n.art;
      const g = Math.min(a.maxGap, Math.max(a.minGap, seg * (1 - a.art))) * opts.articulation;
      return Math.min(Math.max(0.01, g), seg * 0.6, Math.max(0, seg - MIN_DUR));
    };
    const close = (n) => {
      const seg = n.lastSeg;
      const gap = gapOf(seg, n);
      const e = n.end;
      n.dur = Math.max(MIN_DUR, e - n.t - gap);
      if (n.orn) expand(n, e, gap);
      delete n.end; delete n.lastSeg; delete n.stacc; delete n.orn; delete n.art;
    };
    const expand = (n, e, gap) => {
      const { kind, aux } = n.orn;
      const total = e - n.t;
      if (kind === 'm') {
        const d = Math.min(orn.mordent ?? 0.075, total / 4);
        n.dur = Math.max(MIN_DUR, d * 0.85);
        ev.push({ t: n.t + d, dur: Math.max(MIN_DUR, d * 0.85), midi: aux, manual: n.manual });
        ev.push({ t: n.t + 2 * d, dur: Math.max(MIN_DUR, total - 2 * d - gap), midi: n.midi, manual: n.manual });
      } else {
        let count = Math.max(2, Math.floor(total / (orn.trill ?? 0.09)));
        if (count % 2) count--;
        const L = total / count;
        n.midi = aux; n.dur = Math.max(MIN_DUR, L * 0.85); // the trill starts on the auxiliary
        for (let k = 1; k < count; k++) {
          const last = k === count - 1;
          ev.push({ t: n.t + k * L, dur: Math.max(MIN_DUR, last ? L - Math.min(gap, L * 0.5) : L * 0.85), midi: k % 2 ? n.mainMidi : aux, manual: n.manual });
        }
      }
      delete n.mainMidi;
    };
    const open = [];
    for (const pl of plan) {
      const str = voiceBar(v, pl.bar);
      if (str === null) { for (const n of tied.values()) close(n); tied = new Map(); continue; }
      let u = 0;
      for (const tok of parseBar(str)) {
        const t = T(pl.p0 + u), tEnd = Tend(pl.p0 + u + tok.dur);
        const d = tEnd - t;
        const manual = lastKeyAtOrBelow(v.manualFrom, pl.bar, v.manual, u);
        const next = new Map();
        if (tok.pitches) {
          for (const m of tok.pitches) {
            let n = tied.get(m);
            if (n && n.manual === manual) { n.end = tEnd; n.lastSeg = d; n.stacc = tok.stacc; tied.delete(m); } else {
              n = { t, dur: 0, midi: m, manual, end: tEnd, lastSeg: d, stacc: tok.stacc, art: artAt(pl.bar, u) };
              if (tok.orn) { n.orn = tok.orn; n.mainMidi = m; }
              ev.push(n); open.push(n);
              const a = arpPos.get(`${pl.bar}:${u}`);
              if (a && manual < 4) (arpGroups.get(a) || arpGroups.set(a, []).get(a)).push(n);
            }
            if (tok.tie) next.set(m, n); else close(n);
          }
        }
        for (const n of tied.values()) close(n); // a tie that found no continuation ends here
        tied = next;
        u += tok.dur;
      }
    }
    for (const n of tied.values()) close(n);
    for (const n of open) if ('end' in n) close(n);
  }
  // arpeggios: roll upwards, keep the ends
  for (const [a, list] of arpGroups) {
    list.sort((x, y) => x.midi - y.midi || x.manual - y.manual);
    const step = a.step * Math.min(1.25, Math.max(0.4, opts.freedom)) / opts.tempo;
    list.forEach((n, k) => { const sh = Math.min(k * step, Math.max(0, n.dur - 0.05)); n.t += sh; n.dur -= sh; });
  }
  // unisons on one key of one manual: play once
  const byKey = new Map();
  for (const e of ev) if (e.dur > 0) { const k = e.manual * 128 + e.midi; (byKey.get(k) || byKey.set(k, []).get(k)).push(e); }
  const drop = new Set();
  let unisons = 0;
  for (const list of byKey.values()) {
    list.sort((a, b) => a.t - b.t || b.dur - a.dur);
    let prev = null;
    for (const e of list) {
      if (prev && e.t < prev.t + prev.dur - 1e-9) {
        unisons++;
        const endMax = Math.max(prev.t + prev.dur, e.t + e.dur);
        if (e.t - prev.t < MIN_DUR + 0.035) { prev.dur = endMax - prev.t; drop.add(e); continue; }
        prev.dur = e.t - prev.t - 0.03;
        e.dur = endMax - e.t;
      }
      prev = e;
    }
  }
  const score = drop.size ? ev.filter((e) => !drop.has(e)) : ev;
  score.sort((a, b) => a.t - b.t || (a.dur === 0 ? -1 : 0) - (b.dur === 0 ? -1 : 0));
  humanize(score, def.humanize || def.expression);
  score.sort((a, b) => a.t - b.t || (a.dur === 0 ? -1 : 0) - (b.dur === 0 ? -1 : 0));
  let duration = 0;
  for (const e of score) duration = Math.max(duration, e.t + e.dur);
  const sections = (def.sections || []).map((s) => ({ ...s, time: timeAt(s.bar, s.at || 0) }));
  const marks = perf.marks.map(({ pos, ...m }) => ({ ...m, time: timeAt(m.bar, m.at || 0) }));
  return { score, duration, sections, marks, timeAt, timeAtPos: T, positionAt, options: opts, unisons };
}

/** Tiny human irregularities: chords are rolled minimally bottom-up, onsets vary by a few ms. Deterministic; ends stay. */
function humanize(score, ex) {
  if (!ex || !(ex.jitter || ex.spread)) return;
  let seed = 565; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const notes = score.filter((e) => e.midi != null);
  for (let i = 0; i < notes.length;) {
    let j = i; while (j < notes.length && notes[j].t - notes[i].t < 1e-4) j++;
    const grp = notes.slice(i, j).sort((x, y) => x.midi - y.midi);
    grp.forEach((n, k) => {
      const want = (grp.length > 2 ? Math.min(ex.spreadMax ?? 0.045, k * (ex.spread || 0)) : 0) + rnd() * (ex.jitter || 0);
      const shift = Math.max(0, Math.min(want, n.dur * 0.25, n.dur - 0.04));
      n.t += shift; n.dur -= shift;
    });
    i = j;
  }
}

/** Initial registration snapshot of a piece for the demo player. */
export const pieceRegistration = (def) => ({
  stops: [...def.registration.stops], couplers: [...def.registration.couplers], tremulants: [...(def.registration.tremulants || [])], swell: { ...(def.registration.swell || {}) },
});

/** Written notes of a piece (ties merged): [{ voice, bar, at, dur (units), midi, orn? }] — for tests. */
export function writtenNotes(def) {
  const out = [];
  for (const v of def.voices) {
    let tied = new Map();
    for (let i = 0; i < v.bars.length; i++) {
      const bar = (v.from || 1) + i;
      let u = 0;
      for (const tok of parseBar(v.bars[i])) {
        const next = new Map();
        for (const m of tok.pitches || []) {
          let n = tied.get(m);
          if (n) { n.dur += tok.dur; tied.delete(m); } else { n = { voice: v.name, bar, at: u, dur: tok.dur, midi: m }; if (tok.orn) n.orn = { ...tok.orn }; if (tok.stacc) n.stacc = true; out.push(n); }
          if (tok.tie) next.set(m, n);
        }
        tied = next;
        u += tok.dur;
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Sanity checks (used by the tests; also handy when correcting the data)
// ---------------------------------------------------------------------------
const STOP_IDS = new Set(STOPS.map((s) => s.id));
const COUPLER_IDS = new Set(COUPLERS.map((c) => c.id));
const TREM_IDS = new Set(ACCESSORIES.filter((a) => a.kind === 'tremulant').map((a) => a.id));
const SWELL_IDS = new Set(ACCESSORIES.filter((a) => a.kind === 'swell-pedal').map((a) => a.id));
const PISTON_IDS = new Set(ACCESSORIES.filter((a) => a.kind !== 'tremulant' && a.kind !== 'swell-pedal').map((a) => a.id));
const isRegId = (id) => STOP_IDS.has(id) || COUPLER_IDS.has(id) || TREM_IDS.has(id);

/** Returns { ok, problems: [string], stats } for a piece definition. */
export function checkPiece(piece) {
  if (piece.interpretations) { // every interpretation is checked; stats are those of the default one
    const runs = Object.keys(piece.interpretations).map((id) => ({ id, r: checkPiece(resolveInterpretation(piece, id)) }));
    const problems = runs.flatMap(({ id, r }) => r.problems.map((p) => `[${id}] ${p}`));
    const dflt = runs.find((x) => x.id === resolveInterpretation(piece).interpretation) || runs[0];
    return { ok: problems.length === 0, problems, stats: dflt.r.stats };
  }
  const def = piece;
  const problems = [];
  const P = (m) => problems.push(`${def.id}: ${m}`);
  const allowed = new Set([...def.scale, ...Object.keys(def.accidentals || {})].map(pcOf));
  const stats = { bars: 0, notes: 0, voices: {} };
  // ids
  const reg = def.registration;
  for (const id of reg.stops) if (!STOP_IDS.has(id)) P(`unbekanntes Register ${id}`);
  for (const id of reg.couplers) if (!COUPLER_IDS.has(id)) P(`unbekannte Koppel ${id}`);
  for (const id of reg.tremulants || []) if (!TREM_IDS.has(id)) P(`unbekannter Tremulant ${id}`);
  for (const id of Object.keys(reg.swell || {})) if (!SWELL_IDS.has(id)) P(`unbekannter Schweller ${id}`);
  const changeSets = [...(def.changes || []), ...def.form.filter((s) => s.reg).map((s) => s.reg)];
  for (const c of changeSets) {
    for (const id of [...(c.on || []), ...(c.off || [])]) if (!isRegId(id)) P(`unbekannte Id in Registrierwechsel: ${id}`);
    for (const id of Object.keys(c.swell || {})) if (!SWELL_IDS.has(id)) P(`unbekannter Schweller ${id}`);
    if (c.ramp && !SWELL_IDS.has(c.ramp.id)) P(`unbekannter Schweller ${c.ramp.id}`);
    if (c.piston && !PISTON_IDS.has(c.piston)) P(`unbekannter Kolben ${c.piston}`);
  }
  // tempo, holds
  if (!(def.bpm >= def.tempoRange[0] && def.bpm <= def.tempoRange[1])) P(`Tempo ${def.bpm} außerhalb ${def.tempoRange}`);
  const tMax = def.tempoMax ?? def.tempoRange[1];
  const validPos = (k) => { const [b, a] = posKey(k); return Number.isInteger(b) && b >= 1 && Number.isFinite(a) && a >= 0 && a <= def.meter; };
  for (const [k, v] of Object.entries(def.tempo || {})) {
    if (!validPos(k)) P(`Tempo-Position ${k} unlesbar`);
    for (const x of [].concat(v)) if (!(x >= 8 && x <= tMax)) P(`Tempowechsel ${k}: ${x} unplausibel`);
  }
  for (const m of def.marks || []) if (!(m.bpm >= 8 && m.bpm <= tMax) || !validPos(`${m.bar}:${m.at || 0}`)) P(`Tempoangabe ${m.label} T. ${m.bar} unplausibel`);
  for (const [k, s] of Object.entries(def.holds || {})) if (!(s > 0 && s <= 5) || !validPos(k)) P(`Halt ${k}: ${s} s unplausibel`);
  for (const [k, s] of Object.entries(def.breaths || {})) if (!(s > 0 && s <= 3) || !validPos(k)) P(`Atem ${k}: ${s} s unplausibel`);
  for (const e of def.entries || []) if (!validPos(e.at) || !((e.breath || 0) <= 1 && (e.first || 0) <= 1)) P(`Einsatz ${e.at} unplausibel`);
  for (const g of def.agogic || []) if (!validPos(g.from) || !validPos(g.to) || cmpPos(posKey(g.from), posKey(g.to)) >= 0 || !(g.depth >= 0 && g.depth <= 0.5) || !((g.every ?? 12) > (g.len ?? 3))) P(`Agogik ${g.from}–${g.to} unplausibel`);
  for (const r of def.articulation || []) if (!validPos(r.from) || !validPos(r.to) || cmpPos(posKey(r.from), posKey(r.to)) >= 0 || (r.art !== undefined && !(r.art > 0.3 && r.art <= 1))) P(`Artikulation ${r.from}–${r.to} unplausibel`);
  // bars: syntax, length, pitch classes, compass
  const played = new Set(def.form.flatMap((s) => Array.from({ length: s.to - s.from + 1 }, (_, i) => s.from + i)));
  stats.bars = def.form.reduce((a, s) => a + s.to - s.from + 1, 0);
  for (const v of def.voices) {
    let lo = Infinity, hi = -Infinity;
    v.bars.forEach((str, i) => {
      const bar = (v.from || 1) + i;
      if (!played.has(bar)) P(`${v.name} T. ${bar} wird nie gespielt`);
      let toks;
      try { toks = parseBar(str); } catch (err) { P(`${v.name} T. ${bar}: ${err.message}`); return; }
      const sum = toks.reduce((a, t) => a + t.dur, 0);
      if (Math.abs(sum - def.meter) > 1e-9) P(`${v.name} T. ${bar}: ${sum} statt ${def.meter} Einheiten`);
      let u = 0;
      for (const t of toks) {
        const man = lastKeyAtOrBelow(v.manualFrom, bar, v.manual, u);
        const [mn, mx] = MANUAL_RANGE[man];
        for (const m of [...(t.pitches || []), ...(t.orn ? [t.orn.aux] : [])]) {
          if (!allowed.has(m % 12)) P(`${v.name} T. ${bar}: ${nameOf(m, true)} nicht in der Tonart`);
          if (m < mn || m > mx) P(`${v.name} T. ${bar}: ${nameOf(m, true)} außerhalb des Umfangs von Manual ${man}`);
          lo = Math.min(lo, m); hi = Math.max(hi, m);
        }
        u += t.dur;
      }
    });
    stats.voices[v.name] = { lo, hi, span: hi - lo };
    if (v.melody && hi - lo > 31) P(`${v.name}: Umfang ${hi - lo} Halbtöne unplausibel`);
  }
  // compiled score: compass, overlaps on one key, durations
  let compiled;
  try { compiled = compilePiece(def); } catch (err) { P(`Übersetzung: ${err.message}`); return { ok: false, problems, stats }; }
  const byKey = new Map();
  for (const e of compiled.score) {
    if (e.dur === 0) continue;
    stats.notes++;
    if (!(e.dur > 0)) P(`Note ohne Dauer bei ${e.t.toFixed(2)} s`);
    const k = `${e.manual}:${e.midi}`;
    (byKey.get(k) || byKey.set(k, []).get(k)).push(e);
  }
  for (const [k, list] of byKey) {
    list.sort((a, b) => a.t - b.t);
    for (let i = 1; i < list.length; i++) if (list[i].t < list[i - 1].t + list[i - 1].dur - 1e-9) P(`Überlappung auf ${k} bei ${list[i].t.toFixed(2)} s`);
  }
  stats.duration = compiled.duration;
  stats.unisons = compiled.unisons;
  return { ok: problems.length === 0, problems, stats };
}

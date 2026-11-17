// Interaction layer of the Royal Albert Hall Grand Organ model:
// picking, computer keyboard, Web MIDI, combination system, register panel,
// camera presets, demo player, pipe-event tracker.
//
// This module is the ONLY emitter on ctx.bus. Events (exact payloads):
//   'noteon' / 'noteoff'  { midi, manual }          key physically played (couplers add none)
//   'stop'                { id, on }                 all 147 STOPS
//   'coupler'             { id, on }                 all 23 COUPLERS
//   'tremulant'           { id, on }                 3 tremulants
//   'swell'               { id, value }              3 swell pedals, value 0 (shut) .. 1 (open)
//   'piston'              { id } | { id, on }        momentary press of any other accessory;
//                                                    toggle-type accessories (setter, rocker
//                                                    tablets, ventils) add their new state `on`
//   'pipeon' / 'pipeoff'  { stopId, division, midi, noteIndex, rank, key }
//                                                    one per sounding pipe, reference counted
// Every control (3D mesh, panel button, keyboard shortcut, demo) goes through
// the same setter functions, which emit on the bus; audio, panel and pipe
// tracker react to the bus.
//
// Importing this file touches neither DOM nor WebAudio, so the pure parts can
// be tested in node.

import { createOrganAudio, voiceKey } from './audio.js';
import { META, STOPS, COUPLERS, ACCESSORIES, stopById, stopsOfDivision } from './stoplist.js';
import { parseMidiFile, midiToScore, formatTime, MIDI_MAX_SECONDS, MIDI_MAX_POLYPHONY, MIDI_MAX_BYTES } from './demos.js';
import { PIECES, compilePiece, pieceRegistration, normalizeOptions, DEFAULT_OPTIONS, interpretationsOf } from './pieces.js';
export { parseMidiFile, midiToScore, splitPedal, foldIntoCompass, capPolyphony, removeOverlaps, formatTime, MIDI_MAX_SECONDS, MIDI_MAX_POLYPHONY } from './demos.js';

export const MANUAL_CHOIR = 0;
export const MANUAL_GREAT = 1;
export const MANUAL_SWELL = 2;
export const MANUAL_SOLO = 3;
export const MANUAL_PEDAL = 4;
export const MANUAL_MIN = 36;
export const MANUAL_MAX = 96;
export const PEDAL_MAX = 67;
export const MANUAL_LABELS = ['Choir', 'Great', 'Swell', 'Solo', 'Pedal'];
export const MANUAL_ROMAN = ['I', 'II', 'III', 'IV', 'Ped.'];

// ---------------------------------------------------------------------------
// Static tables & labels
// ---------------------------------------------------------------------------
export const DIV_LABEL = { pedal: 'Pedal', choir: 'Choir', orchestral: 'Orchestral', great: 'Great', swell: 'Swell', solo: 'Solo', bombard: 'Bombard' };
export const DIV_DE = {
  pedal: 'Pedalwerk', choir: 'Chorwerk (Choir, unverschlossen)', orchestral: 'Orchesterwerk (Orchestral, im Schwellkasten)',
  great: 'Hauptwerk (Great)', swell: 'Schwellwerk (Swell)', solo: 'Solowerk (Solo, im Schwellkasten)', bombard: 'Bombardwerk (Bombard)',
};
const DIV_ALIASES = {
  pedal: 'pedal ped pedalwerk', choir: 'choir chor chorwerk i', orchestral: 'orchestral orchester orchesterwerk i',
  great: 'great hauptwerk hw ii', swell: 'swell schwellwerk sw iii', solo: 'solo solowerk iv', bombard: 'bombard bombardwerk iv',
};
const FAMILY_DE = {
  principal: 'Prinzipal principal', flute: 'Flöte flute floete', string: 'Streicher string', reed: 'Zunge zungen reed',
  mutation: 'Aliquot mutation', mixture: 'Mixtur mixture gemischt', percussion: 'Schlagwerk percussion glocken',
};
const SWELL_BOX_OF_MANUAL = ['orchestral-swell-pedal', 'swell-swell-pedal', 'swell-swell-pedal', 'solo-swell-pedal', 'swell-swell-pedal'];

const ACC_BY_ID = new Map(ACCESSORIES.map((a) => [a.id, a]));
const STOP_IDS = STOPS.map((s) => s.id);
const STOP_SET = new Set(STOP_IDS);
const COUPLER_BY_ID = new Map(COUPLERS.map((c) => [c.id, c]));
const STOP_BY_NUMBER = new Map(STOPS.map((s) => [s.number, s]));
export const TREMULANT_IDS = ACCESSORIES.filter((a) => a.kind === 'tremulant').map((a) => a.id);
export const SWELL_IDS = ACCESSORIES.filter((a) => a.kind === 'swell-pedal').map((a) => a.id);
/** every accessory that is operated as a piston / tablet (all except tremulants and swell pedals) */
export const PISTON_IDS = ACCESSORIES.filter((a) => a.kind !== 'tremulant' && a.kind !== 'swell-pedal').map((a) => a.id);
const TOGGLE_ACCESSORIES = new Set(['great-pedal-combinations-coupled', 'swell-on-general-toe-pistons', 'ventils']);

const numOf = (id) => { const m = /-(\d+)$/.exec(id); return m ? +m[1] : null; };

export function pitchLabel(s) {
  if (!s || s.percussion || !s.pitch) return '';
  if (/^[IVX]+$/.test(s.pitch)) return s.pitch;
  return s.pitch.replace(' 1/3', '⅓').replace(' 2/3', '⅔').replace(' 3/5', '⅗') + '′';
}
export function pitchSpoken(s) {
  if (!s || s.percussion) return 'Schlagwerk';
  if (/^[IVX]+$/.test(s.pitch)) return `${s.pitch}-fach`;
  return `${s.pitch} Fuß`;
}
export const stopLabel = (s) => `${s.name} ${pitchLabel(s)}`.trim();

export function derivedInfo(s) {
  if (!s || !s.derived) return null;
  const src = stopById(s.derived.from);
  if (!src) return null;
  const st = s.derived.semitones;
  if (s.resultant) {
    return { kind: 'Resultante', short: `↗ aus Nr. ${src.number}`, text: `Akustischer Bass (Resultante 64′): ${src.name} ${pitchLabel(src)} (Nr. ${src.number}) erklingt in 32′- und 21⅓′-Lage zusammen` };
  }
  if (s.derived.kind === 'transmission') {
    return { kind: 'Transmission', short: `↗ aus Nr. ${src.number}`, text: `Transmission: dieselben Pfeifen wie Nr. ${src.number} ${src.name} ${pitchLabel(src)} (${DIV_LABEL[src.division]}) in gleicher Tonhöhe` };
  }
  const dir = st < 0 ? `${-st} Halbtöne tiefer` : `${st} Halbtöne höher`;
  return { kind: 'Extension', short: `↗ aus Nr. ${src.number}`, text: `Extension: Pfeifenreihe von Nr. ${src.number} ${src.name} ${pitchLabel(src)}, ${dir} angespielt (zusätzliche Pfeifen nur am Rand)` };
}

const SEQ_WHERE = {
  'sequencer-advance-great': 'unter dem Great-Diskant', 'sequencer-advance-swell': 'unter dem Swell-Diskant',
  'sequencer-advance-toe': 'Fußtritt', 'sequencer-back-swell': 'unter dem Swell-Bass', 'sequencer-back-toe': 'Fußtritt',
  'sequencer-advance-rocker': 'Wippe am Diskant-Backenstück', 'sequencer-back-rocker': 'Wippe am Diskant-Backenstück',
};
const couplerName = (id) => (COUPLER_BY_ID.get(id) ? COUPLER_BY_ID.get(id).name : id);

/** German label of an accessory. */
export function accessoryLabel(a) {
  if (typeof a === 'string') a = ACC_BY_ID.get(a);
  if (!a) return '';
  const n = numOf(a.id);
  switch (a.kind) {
    case 'tremulant': return `Tremulant ${DIV_LABEL[a.division]}`;
    case 'swell-pedal': return a.division === 'solo' ? 'Schwelltritt Solo & Bombard' : `Schwelltritt ${DIV_LABEL[a.division]}`;
    case 'piston':
      if (a.adjustable) return `${DIV_LABEL[a.division]} ${n}`;
      if (a.unnamed) return 'Bombard 6 (unbenannt)';
      return `${a.name} (fest)`;
    case 'toe-piston': return a.duplicates ? `General ${n} (Fuß)` : `Pedal ${n} (Fuß)`;
    case 'general-piston': return `General ${n}`;
    case 'reversible-piston': return a.stop ? 'Wechsel Pedal Ophicleide' : `Wechsel ${couplerName(a.coupler)}`;
    case 'reversible-toe-piston': return `Wechsel (Fuß) ${[].concat(a.coupler).map(couplerName).join(' + ')}`;
    case 'sequencer': return `Sequenzer ${a.action === 'advance' ? 'vor' : 'zurück'} (${SEQ_WHERE[a.id] || ''})`;
    case 'rocker-tablet':
      if (a.action) return `Sequenzer ${a.action === 'advance' ? 'vor' : 'zurück'} (Wippe)`;
      if (a.id === 'great-pedal-combinations-coupled') return 'Great- & Pedalkombinationen gekoppelt';
      if (a.id === 'swell-on-general-toe-pistons') return 'Swell-Kombinationen auf General-Fußtritten';
      return a.name;
    case 'cancel': return a.division === 'pedal' ? 'Auslöser Pedal (Fuß)' : `Auslöser ${MANUAL_LABELS[a.manual]}`;
    case 'general-cancel': return 'Generalauslöser';
    case 'setter': return 'Setzer';
    case 'combination': return 'Speicherebene';
    case 'ventil': return 'Ventile';
    default: return a.name;
  }
}

/** German description of what an accessory does (tooltips). */
export function accessoryHint(a) {
  if (typeof a === 'string') a = ACC_BY_ID.get(a);
  if (!a) return '';
  switch (a.kind) {
    case 'piston': return a.adjustable ? 'Einstellbarer Divisionalkolben' : 'Fester Kolben' + (a.stops ? `: ${a.stops.map((id) => stopById(id)?.name).join(', ')}` : '');
    case 'toe-piston': return a.duplicates ? 'General-Fußtritt (wie Generalkolben)' : 'Einstellbarer Pedal-Fußtritt';
    case 'general-piston': return 'Einstellbarer Generalkolben (ganze Orgel)';
    case 'reversible-piston': case 'reversible-toe-piston': return 'Wechselkolben: schaltet ein bzw. aus';
    case 'sequencer': return 'Schaltet durch die Generalkombinationen';
    case 'rocker-tablet': return a.action ? 'Schaltet durch die Generalkombinationen' : 'Umschalter';
    case 'cancel': return 'Stößt alle Register und Koppeln dieses Manuals ab';
    case 'general-cancel': return 'Stößt alle Register, Koppeln und Tremulanten ab';
    case 'setter': return 'Setzer: danach einen Kolben drücken, um die aktuelle Registrierung zu speichern';
    case 'combination': return 'Wechselt die Speicherebene (1–64) der Setzeranlage';
    case 'ventil': return 'Ventilschalter (Windzufuhr) – ohne Klangwirkung im Modell';
    default: return '';
  }
}

// ---------------------------------------------------------------------------
// Combination scopes and default combinations
// ---------------------------------------------------------------------------
const ids = (div, names) => names.map((n) => `${div}-${n}`);
const stopsOfDivs = (...divs) => STOPS.filter((s) => divs.includes(s.division)).map((s) => s.id);
const couplersTo = (man, pred = () => true) => COUPLERS.filter((c) => c.to === man && pred(c)).map((c) => c.id);

const DIV_SCOPE = {
  choir: { stops: stopsOfDivs('choir'), couplers: couplersTo(0, (c) => c.from !== 'orchestral'), tremulants: [] },
  orchestral: { stops: stopsOfDivs('orchestral'), couplers: COUPLERS.filter((c) => c.from === 'orchestral').map((c) => c.id), tremulants: ['orchestral-tremulant'] },
  great: { stops: stopsOfDivs('great'), couplers: couplersTo(1), tremulants: [] },
  swell: { stops: stopsOfDivs('swell'), couplers: couplersTo(2), tremulants: ['swell-tremulant'] },
  solo: { stops: stopsOfDivs('solo'), couplers: couplersTo(3, (c) => c.from !== 'bombard'), tremulants: ['solo-tremulant'] },
  bombard: { stops: stopsOfDivs('bombard'), couplers: ['bombard-octave'], tremulants: [] },
  pedal: { stops: stopsOfDivs('pedal'), couplers: couplersTo(4), tremulants: [] },
};
const ALL_SCOPE = { stops: STOP_IDS, couplers: COUPLERS.map((c) => c.id), tremulants: TREMULANT_IDS };
const union = (...sc) => ({
  stops: [...new Set(sc.flatMap((s) => s.stops))], couplers: [...new Set(sc.flatMap((s) => s.couplers))], tremulants: [...new Set(sc.flatMap((s) => s.tremulants))],
});
const CANCEL_SCOPE = {
  'choir-cancel': union(DIV_SCOPE.choir, DIV_SCOPE.orchestral),
  'great-cancel': DIV_SCOPE.great,
  'swell-cancel': DIV_SCOPE.swell,
  'solo-cancel': union(DIV_SCOPE.solo, DIV_SCOPE.bombard),
  'pedal-cancel-toe': DIV_SCOPE.pedal,
  'general-cancel': ALL_SCOPE,
};

/** Which stops / couplers / tremulants an accessory's combination covers. */
export function scopeOf(id) {
  const a = ACC_BY_ID.get(id);
  if (!a) return null;
  if (CANCEL_SCOPE[id]) return CANCEL_SCOPE[id];
  if (a.kind === 'general-piston' || a.duplicates) return ALL_SCOPE;
  if (a.kind === 'piston' || a.kind === 'toe-piston') {
    const sc = DIV_SCOPE[a.division];
    if (!sc) return null;
    return a.adjustable ? sc : { stops: sc.stops, couplers: [], tremulants: [] };
  }
  return null;
}

const snap = (stops, couplers = [], tremulants = []) => ({ stops, couplers, tremulants });
const cum = (div, steps) => { const out = []; let acc = []; for (const s of steps) { acc = acc.concat(ids(div, s)); out.push([...new Set(acc)]); } return out; };

const GREAT = cum('great', [
  ['hohl-flute'], ['open-diapason-4'], ['open-diapason-3', 'harmonic-flute'], ['open-diapason-2', 'octave'],
  ['open-diapason-1', 'principal', 'super-octave'], ['double-open-diapason', 'quint', 'octave-quint', 'fifteenth'],
  ['mixture'], ['harmonics', 'fourniture', 'double-claribel-flute', 'geigen'], ['tromba', 'harmonic-trumpet', 'harmonic-clarion', 'cymbale'],
  ['contra-tromba', 'octave-tromba', 'posaune', 'open-diapason-5', 'contra-violone', 'contra-gamba', 'bourdon', 'viola-da-gamba'],
]);
GREAT[2] = ids('great', ['open-diapason-3', 'hohl-flute', 'harmonic-flute']);
const SWELL = [
  ids('swell', ['salicional', 'vox-angelica']),
  ids('swell', ['claribel-flute', 'salicional', 'vox-angelica']),
  ids('swell', ['claribel-flute', 'harmonic-flute']),
  ids('swell', ['open-diapason', 'claribel-flute', 'principal']),
  ids('swell', ['open-diapason', 'claribel-flute', 'viola-da-gamba', 'principal', 'oboe']),
  ...cum('swell', [['open-diapason', 'bourdon', 'claribel-flute', 'principal', 'super-octave', 'mixture'], ['octave-quint', 'fourniture', 'trumpet'],
    ['double-open-diapason', 'clarion', 'oboe', 'harmonic-piccolo'], ['double-trumpet', 'viola'], ['tuba', 'tuba-clarion', 'contra-oboe']]),
];
const CHOIR = [
  ids('choir', ['lieblich-gedeckt']),
  ids('choir', ['dulciana', 'lieblich-gedeckt', 'lieblich-flute']),
  ids('choir', ['open-diapason', 'lieblich-gedeckt', 'gemshorn']),
  ids('choir', ['lieblich-gedeckt', 'lieblich-flute', 'nazard', 'flageolet', 'tierce']),
  ids('choir', ['open-diapason', 'lieblich-gedeckt', 'gemshorn', 'flageolet', 'mixture', 'trumpet', 'clarion']),
];
const ORCH_STR = ['contra-viole', 'violoncello', 'viole-dorchestre-i', 'viole-dorchestre-ii', 'violes-celestes', 'viole-octaviante'];
const ORCH = [
  ids('orchestral', ['viole-sourdine']),
  ids('orchestral', ['viole-dorchestre-i', 'violes-celestes']),
  ids('orchestral', ['harmonic-flute', 'concert-flute']),
  ids('orchestral', ORCH_STR),
  ids('orchestral', [...ORCH_STR, 'cornet-de-violes', 'quintaton', 'harmonic-flute', 'concert-flute', 'harmonic-piccolo', 'double-clarinet', 'clarinet', 'orchestral-hautboy', 'cor-anglais']),
];
const SOLO = [
  ids('solo', ['unda-maris']),
  ids('solo', ['harmonic-claribel-flute', 'wald-flute']),
  ids('solo', ['flute-a-pavillon', 'doppel-flute', 'flauto-traverso']),
  ids('solo', ['corno-di-bassetto', 'french-horn', 'doppel-flute']),
  ids('solo', ['contra-bass', 'flute-a-pavillon', 'doppel-flute', 'harmonic-claribel-flute', 'wald-flute', 'flauto-traverso', 'piccolo-traverso',
    'double-bassoon', 'hautboy', 'bassoon', 'double-horn', 'french-horn', 'corno-di-bassetto']),
];
const PEDAL = [
  ids('pedal', ['sub-bass']),
  ids('pedal', ['sub-bass', 'flute']),
  ids('pedal', ['violone', 'sub-bass', 'flute']),
  ids('pedal', ['open-wood-ii', 'sub-bass', 'flute']),
  ids('pedal', ['open-diapason-ii', 'open-wood-ii', 'sub-bass', 'principal', 'flute']),
  ...cum('pedal', [['open-diapason-i', 'open-wood-i', 'open-wood-ii', 'octave-wood', 'principal', 'super-octave', 'quint'],
    ['double-open-wood', 'violone', 'mixture', 'octave-quint', 'fagotto'],
    ['double-open-diapason', 'harmonics', 'trombone', 'bombard', 'posaune', 'violoncello'],
    ['ophicleide', 'clarion', 'quint-trombone', 'double-trombone', 'open-diapason-ii'],
    ['double-ophicleide', 'octave-posaune', 'acoustic-bass', 'contra-violone', 'double-quint']]),
];
const PEDAL_COUPLERS = (n) => (n <= 3 ? ['swell-to-pedal'] : n <= 9 ? ['swell-to-pedal', 'great-to-pedal'] : ['swell-to-pedal', 'great-to-pedal', 'solo-to-pedal']);
const BOMBARD_ENCLOSED = STOPS.filter((s) => s.division === 'bombard' && s.subdivision !== 'bombard-tubas').map((s) => s.id);
const BOMBARD_ALL = stopsOfDivs('bombard');
const BOMBARD_G10 = ids('bombard', ['bombardon', 'orchestral-trumpet', 'cornopean', 'orchestral-clarion']);

const GENERAL_PLAN = [
  // [swell, great, choir, orchestral, solo, bombard, pedal, couplers, tremulants]
  [1, 0, 1, 0, 0, null, 1, ['swell-to-pedal'], ['swell-tremulant']],
  [3, 1, 2, 0, 0, null, 2, ['swell-to-great', 'swell-to-pedal'], []],
  [4, 2, 3, 1, 0, null, 3, ['swell-to-great', 'swell-to-pedal', 'great-to-pedal'], []],
  [5, 3, 3, 2, 2, null, 4, ['swell-to-great', 'swell-to-pedal', 'great-to-pedal'], []],
  [6, 4, 3, 3, 3, null, 5, ['swell-to-great', 'swell-to-pedal', 'great-to-pedal', 'swell-to-choir'], []],
  [6, 5, 4, 4, 3, null, 6, ['swell-to-great', 'swell-to-pedal', 'great-to-pedal', 'swell-to-choir'], []],
  [7, 6, 4, 4, 4, null, 7, ['swell-to-great', 'swell-to-pedal', 'great-to-pedal', 'swell-to-choir'], []],
  [8, 7, 5, 5, 4, null, 8, ['swell-to-great', 'swell-to-pedal', 'great-to-pedal', 'swell-to-choir', 'choir-to-great'], []],
  [9, 8, 5, 5, 5, null, 8, ['swell-to-great', 'swell-to-pedal', 'great-to-pedal', 'swell-to-choir', 'choir-to-great'], []],
  [9, 9, 5, 5, 5, BOMBARD_G10, 9, ['swell-to-great', 'swell-to-pedal', 'great-to-pedal', 'swell-to-choir', 'choir-to-great', 'solo-to-great'], []],
  [10, 10, 5, 5, 5, BOMBARD_ENCLOSED, 9, ['swell-to-great', 'swell-to-pedal', 'great-to-pedal', 'swell-to-choir', 'choir-to-great', 'solo-to-great', 'solo-to-pedal'], []],
  [10, 10, 5, 5, 5, BOMBARD_ALL, 10, ['swell-to-great', 'swell-to-pedal', 'great-to-pedal', 'swell-to-choir', 'choir-to-great', 'solo-to-great', 'solo-to-pedal', 'solo-to-choir', 'tubas-on-choir'], []],
];
const nth = (arr, n) => (n ? arr[n - 1] : []);

function buildDefaults() {
  const d = {};
  for (let i = 1; i <= 10; i++) {
    d[`great-piston-${i}`] = snap(GREAT[i - 1], i >= 2 ? ['swell-to-great'] : []);
    d[`swell-piston-${i}`] = snap(SWELL[i - 1], i >= 10 ? ['swell-octave'] : [], i <= 2 ? ['swell-tremulant'] : []);
    d[`pedal-toe-piston-${i}`] = snap(PEDAL[i - 1], PEDAL_COUPLERS(i));
  }
  for (let i = 1; i <= 5; i++) {
    d[`choir-piston-${i}`] = snap(CHOIR[i - 1], i >= 4 ? ['swell-to-choir'] : []);
    d[`orchestral-piston-${i}`] = snap(ORCH[i - 1], [], i === 2 ? ['orchestral-tremulant'] : []);
    d[`solo-piston-${i}`] = snap(SOLO[i - 1], [], i === 1 || i === 4 ? ['solo-tremulant'] : []);
  }
  GENERAL_PLAN.forEach(([sw, gt, ch, or, so, bo, pe, cp, tr], i) => {
    d[`general-piston-${i + 1}`] = snap([...nth(SWELL, sw), ...nth(GREAT, gt), ...nth(CHOIR, ch), ...nth(ORCH, or), ...nth(SOLO, so), ...(bo || []), ...nth(PEDAL, pe)], cp, tr);
  });
  // fixed pistons
  for (const a of ACCESSORIES) {
    if (a.kind !== 'piston' || a.adjustable) continue;
    if (a.stops) d[a.id] = snap([...a.stops]);
    else if (a.id === 'bombard-piston-full-enclosed') d[a.id] = snap([...BOMBARD_ENCLOSED]);
    else d[a.id] = snap([...BOMBARD_ALL]); // the unnamed 6th Bombard piston: assumed "full Bombard"
  }
  return d;
}
export const DEFAULT_COMBINATIONS = buildDefaults();
export const TUTTI_REGISTRATION = DEFAULT_COMBINATIONS['general-piston-12'];
export const DEFAULT_REGISTRATION = snap(
  [...ids('great', ['open-diapason-2', 'hohl-flute', 'octave']), ...ids('swell', ['open-diapason', 'claribel-flute', 'principal']), ...ids('pedal', ['sub-bass', 'violone', 'flute']),
    // Choir and Solo are playable from the start as well
    ...ids('choir', ['open-diapason', 'lieblich-gedeckt', 'gemshorn']), ...ids('orchestral', ['harmonic-flute', 'concert-flute']),
    ...ids('solo', ['doppel-flute', 'harmonic-claribel-flute', 'wald-flute'])],
  ['swell-to-great', 'great-to-pedal']);
export const DEFAULT_SWELL = 0.7;

// ---------------------------------------------------------------------------
// Combination system (pure; state access injected)
// ---------------------------------------------------------------------------
export const COMBINATION_STORAGE_KEY = 'rah-orgel-kombinationen-v1';
export const MEMORY_LEVELS = 64;

/**
 * getState()            -> { stops: Set, couplers: Set, tremulants: Set }
 * apply(scope, snapshot) applies the snapshot inside the scope (ids in scope not in snapshot go off)
 * setCoupler(id, on), setStop(id, on) for reversibles
 * storage               localStorage-like or null
 * onChange(info)        UI feedback { message, kind }
 */
export function createCombinationSystem({ getState, apply, setStop, setCoupler, storage = null, onChange = () => {} }) {
  let level = 1;
  let armed = false;
  let seq = -1;
  const toggles = new Set(['ventils']);
  let memory = {};
  try {
    const raw = storage && storage.getItem(COMBINATION_STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (data && typeof data === 'object') {
        memory = data.levels && typeof data.levels === 'object' ? data.levels : {};
        if (Number.isInteger(data.level) && data.level >= 1 && data.level <= MEMORY_LEVELS) level = data.level;
      }
    }
  } catch { memory = {}; }

  function persist() {
    try { if (storage) storage.setItem(COMBINATION_STORAGE_KEY, JSON.stringify({ level, levels: memory })); } catch { /* quota / private mode */ }
  }
  const sanitize = (s) => ({
    stops: (s && Array.isArray(s.stops) ? s.stops : []).filter((id) => STOP_SET.has(id)),
    couplers: (s && Array.isArray(s.couplers) ? s.couplers : []).filter((id) => COUPLER_BY_ID.has(id)),
    tremulants: (s && Array.isArray(s.tremulants) ? s.tremulants : []).filter((id) => TREMULANT_IDS.includes(id)),
  });
  function combination(id) {
    const user = memory[level] && memory[level][id];
    return sanitize(user || DEFAULT_COMBINATIONS[id] || snap([]));
  }
  function capture(scope) {
    const st = getState();
    return {
      stops: scope.stops.filter((id) => st.stops.has(id)),
      couplers: scope.couplers.filter((id) => st.couplers.has(id)),
      tremulants: scope.tremulants.filter((id) => st.tremulants.has(id)),
    };
  }
  /** maps a general toe piston to the piston whose memory it uses */
  function target(id) {
    const a = ACC_BY_ID.get(id);
    if (a && a.duplicates) {
      if (toggles.has('swell-on-general-toe-pistons')) {
        const n = numOf(id);
        return n <= 10 ? `swell-piston-${n}` : null;
      }
      return a.duplicates;
    }
    return id;
  }
  function recall(id) {
    const t = target(id);
    if (!t) { onChange({ kind: 'info', message: `${accessoryLabel(id)}: nicht belegt` }); return false; }
    const sc = scopeOf(t);
    if (!sc) return false;
    apply(sc, combination(t));
    const a = ACC_BY_ID.get(t);
    if (a.kind === 'general-piston') seq = numOf(t) - 1;
    if (a.division === 'great' && a.adjustable && toggles.has('great-pedal-combinations-coupled')) {
      const p = `pedal-toe-piston-${numOf(t)}`;
      if (ACC_BY_ID.has(p)) apply(scopeOf(p), combination(p));
    }
    return true;
  }
  function store(id) {
    const t = target(id);
    const a = t && ACC_BY_ID.get(t);
    if (!a || !a.adjustable) { onChange({ kind: 'warn', message: `${accessoryLabel(id)} ist fest eingestellt – nicht speicherbar` }); return false; }
    const sc = scopeOf(t);
    (memory[level] ||= {})[t] = capture(sc);
    persist();
    onChange({ kind: 'stored', message: `${accessoryLabel(t)} gespeichert (Ebene ${level})` });
    return true;
  }
  function cancel(id) { apply(CANCEL_SCOPE[id], snap([])); }

  function press(id) {
    const a = ACC_BY_ID.get(id);
    if (!a) return { ok: false };
    switch (a.kind) {
      case 'piston': case 'toe-piston': case 'general-piston':
        if (armed) { armed = false; const ok = store(id); onChange({ kind: 'setter', armed }); return { ok, action: 'store' }; }
        return { ok: recall(id), action: 'recall' };
      case 'general-cancel': case 'cancel':
        cancel(id); seq = a.kind === 'general-cancel' ? -1 : seq; return { ok: true, action: 'cancel' };
      case 'setter':
        armed = !armed; onChange({ kind: 'setter', armed, message: armed ? 'Setzer aktiv – Kolben drücken zum Speichern' : 'Setzer aus' });
        return { ok: true, action: 'setter', on: armed };
      case 'reversible-piston': case 'reversible-toe-piston': {
        const st = getState();
        if (a.stop) { setStop(a.stop, !st.stops.has(a.stop)); return { ok: true, action: 'reversible' }; }
        const list = [].concat(a.coupler);
        const on = !list.every((c) => st.couplers.has(c));
        for (const c of list) setCoupler(c, on);
        return { ok: true, action: 'reversible', on };
      }
      case 'sequencer': case 'rocker-tablet':
        if (a.action) {
          seq = a.action === 'advance' ? (seq + 1) % 12 : (seq <= 0 ? 11 : seq - 1);
          recall(`general-piston-${seq + 1}`);
          onChange({ kind: 'info', message: `Sequenzer: General ${seq + 1}` });
          return { ok: true, action: 'sequencer', step: seq + 1 };
        }
      // falls through: toggle tablets
      case 'ventil': {
        const on = !toggles.has(id);
        if (on) toggles.add(id); else toggles.delete(id);
        onChange({ kind: 'toggle', id, on, message: `${accessoryLabel(a)}: ${on ? 'ein' : 'aus'}` });
        return { ok: true, action: 'toggle', on };
      }
      case 'combination':
        level = (level % MEMORY_LEVELS) + 1; persist();
        onChange({ kind: 'level', level, message: `Speicherebene ${level} von ${MEMORY_LEVELS}` });
        return { ok: true, action: 'level', level };
      default:
        return { ok: false };
    }
  }

  return {
    press, recall, store, combination,
    isArmed: () => armed,
    setArmed(v) { armed = !!v; onChange({ kind: 'setter', armed }); },
    getLevel: () => level,
    setLevel(l) { if (Number.isInteger(l) && l >= 1 && l <= MEMORY_LEVELS) { level = l; persist(); onChange({ kind: 'level', level }); } },
    resetLevel() { delete memory[level]; persist(); onChange({ kind: 'info', message: `Ebene ${level}: Werkseinstellung wiederhergestellt` }); },
    isToggleOn: (id) => toggles.has(id),
    sequencerStep: () => seq + 1,
  };
}

// ---------------------------------------------------------------------------
// Pipe tracker: emits 'pipeon' / 'pipeoff' (pure apart from the bus)
// ---------------------------------------------------------------------------
export function createPipeTracker(bus, getReg) {
  const held = new Map();   // "manual:midi" -> Map(pipeKey -> payload)
  const counts = new Map(); // pipeKey -> { n, payload }
  const pipesFor = (midi, manual) => {
    const out = new Map();
    let v;
    try { v = voiceKey(getReg(), midi, manual); } catch { return out; }
    for (const r of v.ranks) {
      if (r.virtual || out.has(r.key)) continue;
      out.set(r.key, { stopId: r.stopId, division: r.division, midi: r.midi, noteIndex: r.noteIndex, rank: r.rank, key: r.key });
    }
    return out;
  };
  const inc = (k, payload) => {
    const c = counts.get(k);
    if (c) { c.n++; return; }
    counts.set(k, { n: 1, payload });
    bus.emit('pipeon', payload);
  };
  const dec = (k) => {
    const c = counts.get(k);
    if (!c) return;
    if (--c.n <= 0) { counts.delete(k); bus.emit('pipeoff', c.payload); }
  };
  function noteOn(midi, manual) {
    const key = `${manual}:${midi}`;
    if (held.has(key)) return;
    const p = pipesFor(midi, manual);
    held.set(key, p);
    for (const [k, payload] of p) inc(k, payload);
  }
  function noteOff(midi, manual) {
    const key = `${manual}:${midi}`;
    const p = held.get(key);
    if (!p) return;
    held.delete(key);
    for (const k of p.keys()) dec(k);
  }
  function refresh() {
    for (const [key, old] of held) {
      const [manual, midi] = key.split(':').map(Number);
      const next = pipesFor(midi, manual);
      for (const [k, payload] of next) if (!old.has(k)) inc(k, payload);   // ons first: no flicker
      for (const k of old.keys()) if (!next.has(k)) dec(k);
      held.set(key, next);
    }
  }
  function releaseAll() { for (const key of [...held.keys()]) { const [m, mi] = key.split(':').map(Number); noteOff(mi, m); } }
  return { noteOn, noteOff, refresh, releaseAll, sounding: () => counts.size, heldKeys: () => held.size };
}

// ---------------------------------------------------------------------------
// Computer keyboard (event.code -> semitones above the base C)
// ---------------------------------------------------------------------------
export const KEY_NOTE_OFFSETS = {
  KeyA: 0, KeyS: 2, KeyD: 4, KeyF: 5, KeyG: 7, KeyH: 9, KeyJ: 11,
  KeyK: 12, KeyL: 14, Semicolon: 16, Quote: 17,
  KeyW: 1, KeyE: 3, KeyT: 6, KeyY: 8, KeyU: 10, KeyO: 13, KeyP: 15,
};
export const KEY_OCTAVE_DOWN = 'KeyZ'; // "Y" on a German keyboard
export const KEY_OCTAVE_UP = 'KeyX';
export const KEY_MANUAL_CODES = ['F1', 'F2', 'F3', 'F4', 'F5']; // Choir, Great, Swell, Solo, Pedal
export const KEY_DIGIT_CODES = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'];
const NUMPAD_CODES = ['Numpad1', 'Numpad2', 'Numpad3', 'Numpad4', 'Numpad5', 'Numpad6', 'Numpad7', 'Numpad8', 'Numpad9', 'Numpad0'];
export const KEYBOARD_BASE = 60;
export const PEDAL_KEYBOARD_BASE = 48;

/** divisional piston bound to Shift+digit n (1..10) for a manual */
export function divisionalPistonFor(manual, n) {
  if (n < 1 || n > 10) return null;
  switch (manual) {
    case 0: return n <= 5 ? `choir-piston-${n}` : `orchestral-piston-${n - 5}`;
    case 1: return `great-piston-${n}`;
    case 2: return `swell-piston-${n}`;
    case 3: return n <= 5 ? `solo-piston-${n}` : ['bombard-piston-tuba', 'bombard-piston-orchestral-trumpet', 'bombard-piston-full-enclosed', 'bombard-piston-tuba-mirabilis', 'bombard-piston-full-tubas'][n - 6];
    case 4: return `pedal-toe-piston-${n}`;
    default: return null;
  }
}

// ---------------------------------------------------------------------------
// Camera presets
// ---------------------------------------------------------------------------
// Facade (layout.js): oak base storey y 0–5.2, three arches with small pipes at
// y ≈ 5.5–10 (x = −5.6, 0, +5.6), groups of 32′/16′ pipes between and outside
// them up to y ≈ 18–19, open-topped chamber behind (z −5…0), console at z ≈ 2.3.
// `fit` (optional): [width, height] in metres that must stay in frame around the
// target; on narrow / portrait screens the camera backs off along its view line.
// `desc`: German one-liner for the help box and the button tooltip.
export const CAMERA_PRESETS = [
  { id: 'totale', label: 'Totale', pos: [0, 7, 36], target: [0, 9.5, 0], fit: [23, 23],
    desc: 'die ganze Orgel mit allen Pfeifenspitzen und dem Spieltisch' },
  { id: 'prospekt', label: 'Prospekt', pos: [0, 9, 20], target: [0, 11.8, 0],
    desc: 'Mittelbogen mit den flankierenden 32′-Pfeifen' },
  { id: 'pfeifenwerk', label: 'Pfeifenwerk', pos: [0, 24, 16], target: [0, 9, -2.5],
    desc: 'von schräg oben in die offene Orgelkammer hinter dem Prospekt' },
  { id: 'spieltisch', label: 'Spieltisch', pos: [0, 2.6, 4.6], target: [0, 1.0, 2.0],
    desc: 'die vier Manuale, Pedal und Registerstaffeln' },
  { id: 'staffel-links', label: 'Staffel links', pos: [0.3, 1.38, 3.3], target: [-0.76, 1.24, 2.24],
    desc: 'Registerstaffel links neben den Manualen' },
  { id: 'staffel-rechts', label: 'Staffel rechts', pos: [-0.3, 1.38, 3.3], target: [0.76, 1.24, 2.24],
    desc: 'Registerstaffel rechts neben den Manualen' },
  { id: 'unten', label: 'Von unten', pos: [-7, 1.2, 5], target: [-7.5, 12, 0],
    desc: 'vom Emporenboden an den großen Pedalpfeifen hinauf' },
  { id: 'chor', label: 'Chor', pos: [16, -1, 20], target: [0, 7, 0],
    desc: 'schräg von den Chorrängen aus' },
];

/** Camera position for a preset, backed off along the view line if `fit` would not be in frame. */
// back-off limit: beyond ≈ 50 m the scene fog (60 m) and the far hall wall take over
export const FIT_MAX_DISTANCE = 52;
export function presetPosition(p, fovDeg, aspect, maxDistance = FIT_MAX_DISTANCE) {
  const [px, py, pz] = p.pos, [tx, ty, tz] = p.target;
  if (!p.fit || !(fovDeg > 0) || !(aspect > 0)) return [px, py, pz];
  const dx = px - tx, dy = py - ty, dz = pz - tz;
  const d = Math.hypot(dx, dy, dz);
  const tv = Math.tan((fovDeg * Math.PI) / 360);
  const need = Math.max(p.fit[1] / 2 / tv, p.fit[0] / 2 / (tv * aspect));
  const k = Math.min(Math.max(need, d), maxDistance) / d;
  if (k <= 1) return [px, py, pz];
  return [tx + dx * k, ty + dy * k, tz + dz * k];
}
export const CAMERA_MOVE_SECONDS = 1.2;
/** phone layout (bottom tab bar, bottom sheets) at or below this viewport width (matches the CSS) */
export const PHONE_PX = 640;

/**
 * Camera position + target for a view so that it is framed inside the part of the screen that
 * is not covered by bars: `top` / `bottom` px are occupied (app bar, tab bar, dock). The `fit`
 * of the view is applied to the visible height only, and camera + target are shifted along the
 * camera's up axis so that the target sits in the centre of the visible band.
 */
export function framedView(view, { fov = 42, width = 1, height = 1, top = 0, bottom = 0, maxDistance = FIT_MAX_DISTANCE } = {}) {
  const visH = Math.max(1, height - top - bottom);
  const tv = Math.tan((fov * Math.PI) / 360);
  const effFov = (Math.atan((tv * visH) / height) * 360) / Math.PI;
  const pos = presetPosition(view, effFov, width / visH, maxDistance);
  const target = [...view.target];
  const cy = (bottom - top) / 2; // px: centre of the visible band above the screen centre
  if (!cy || !(height > 0)) return { pos, target };
  const f = [target[0] - pos[0], target[1] - pos[1], target[2] - pos[2]];
  const d = Math.hypot(...f);
  if (!(d > 0)) return { pos, target };
  f[0] /= d; f[1] /= d; f[2] /= d;
  const rl = Math.hypot(f[2], f[0]);
  if (rl < 1e-6) return { pos, target }; // looking straight up / down
  const r = [-f[2] / rl, 0, f[0] / rl];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const s = (-cy * 2 * d * tv) / height; // world units: move camera + target down -> scene up
  for (let i = 0; i < 3; i++) { pos[i] += u[i] * s; target[i] += u[i] * s; }
  return { pos, target };
}

/** On-screen keyboard geometry for a compass: whites [{ midi, i }], blacks [{ midi, x }] (x in white-key widths). */
export function keyboardLayout(lo, hi) {
  const whites = [], blacks = [];
  const isBlack = (m) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
  for (let m = lo; m <= hi; m++) {
    if (isBlack(m)) blacks.push({ midi: m, x: whites.length - 0.31 });
    else whites.push({ midi: m, i: whites.length });
  }
  return { whites, blacks, whiteCount: whites.length, isBlack };
}

/** Ready-made registrations (factory general pistons; Tutti is reversible, "Alles ab" = general cancel). */
export const QUICK_REGISTRATIONS = [
  { id: 'leise', label: 'Leise', piston: 'general-piston-2', title: 'Leise: Flöten und zarte Streicher (wie General 2)' },
  { id: 'mittel', label: 'Mittel', piston: 'general-piston-5', title: 'Mittel: Prinzipale mit Koppeln (wie General 5)' },
  { id: 'voll', label: 'Voll', piston: 'general-piston-9', title: 'Voll: Plenum mit Zungen (wie General 9)' },
  { id: 'tutti', label: 'Tutti', title: 'Tutti: volles Werk ein / zurück zur vorigen Registrierung' },
  { id: 'aus', label: 'Alles ab', title: 'Generalauslöser: alle Register und Koppeln ab' },
];
export const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

// ---------------------------------------------------------------------------
// Technik-Modus (pure parts): ghosting, station data, views
// ---------------------------------------------------------------------------
// Contract of js/technik.js (every member optional): group.userData.api =
// { setActive(on), isActive(), systems: [{ id, label, color }], setSystemVisible(id, on),
//   stations: [{ id, system, title, text, position: Vector3, view: { pos, target } }],
//   facts: { sourced, assumed, sources }, stats }. Optional extra honoured here:
//   isAnimating() -> bool (lets the frame loop idle while the mode is on).
export const TECHNIK_KEY = 'F8';
export const PERF_KEY = 'F9';
/** opacity of each ghosted group in Technik-Modus (a material shared by several groups gets the highest) */
export const GHOST_OPACITY = Object.freeze({ case: 0.15, hall: 0.12, pipes: 0.25, console: 0.5 });
/** hall meshes kept (opaque) in Technik-Modus; every other hall mesh is hidden (ghosted walls only clutter) */
export const HALL_KEEP = /floor|stage|boden/i;
export const TECHNIK_SYSTEMS_DEFAULT = Object.freeze([
  { id: 'wind', label: 'Wind', color: '#4aa3ff' },
  { id: 'elektrik', label: 'Elektrik', color: '#ffd34a' },
  { id: 'mechanik', label: 'Mechanik', color: '#ff5a4a' },
]);
export const TECHNIK_OVERVIEW = Object.freeze({
  id: 'technik-uebersicht', label: 'Technik-Übersicht', pos: [17, 16, 21], target: [0, 8.5, -2.5], fit: [24, 22],
  desc: 'schräg von oben in die durchscheinende Orgel mit allen technischen Anlagen',
});

const isRenderable = (o) => !!(o && (o.isMesh || o.isLine || o.isPoints || o.isSprite));
const matsOf = (o) => (Array.isArray(o.material) ? o.material : o.material ? [o.material] : []);

/**
 * Ghosting of the organ groups. Traverses the groups once (on the first apply),
 * remembers transparent / opacity / depthWrite of every material exactly once
 * (materials are shared between meshes), castShadow of every caster and the
 * visibility of hidden hall meshes, and restores all of it exactly.
 * Only those three material properties are touched, so ShaderMaterials and
 * onBeforeCompile materials keep working (needsUpdate only when `transparent`
 * flips). Materials also used by `exclude` (the technik group) are never ghosted.
 * hall: 'hide' (default: every hall mesh not matching hallKeep is hidden) or 'ghost'.
 */
export function createGhoster({ groups = {}, exclude = null, opacity = GHOST_OPACITY, hall = 'hide', hallKeep = HALL_KEEP } = {}) {
  let plan = null;
  let active = false;
  const savedMat = new Map();
  const savedCast = new Map();
  const savedVis = new Map();
  function build() {
    const excluded = new Set();
    if (exclude && typeof exclude.traverse === 'function') exclude.traverse((o) => { if (isRenderable(o)) for (const m of matsOf(o)) excluded.add(m); });
    const mats = new Map();
    const casters = [];
    const hide = [];
    for (const [name, op] of Object.entries(opacity)) {
      const g = groups && groups[name];
      if (!g || g === exclude || typeof g.traverse !== 'function') continue;
      g.traverse((o) => {
        if (!isRenderable(o)) return;
        if (name === 'hall' && hall === 'hide') {
          if (!hallKeep.test(o.name || '')) hide.push(o);
          return; // kept hall meshes (floor) stay untouched and opaque
        }
        if (o.castShadow) casters.push(o);
        for (const m of matsOf(o)) {
          if (!m || typeof m !== 'object' || excluded.has(m)) continue;
          mats.set(m, Math.max(mats.get(m) ?? 0, op));
        }
      });
    }
    plan = { mats, casters, hide };
  }
  function apply() {
    if (active) return false;
    if (!plan) build();
    for (const [m, op] of plan.mats) {
      savedMat.set(m, { transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite });
      const was = m.transparent;
      m.transparent = true;
      m.opacity = Math.min(typeof m.opacity === 'number' ? m.opacity : 1, op);
      m.depthWrite = false;
      if (!was) m.needsUpdate = true;
    }
    for (const o of plan.casters) { savedCast.set(o, o.castShadow); o.castShadow = false; }
    for (const o of plan.hide) { savedVis.set(o, o.visible); o.visible = false; }
    active = true;
    return true;
  }
  function restore() {
    if (!active) return false;
    for (const [m, s] of savedMat) {
      const flip = m.transparent !== s.transparent;
      m.transparent = s.transparent; m.opacity = s.opacity; m.depthWrite = s.depthWrite;
      if (flip) m.needsUpdate = true;
    }
    for (const [o, v] of savedCast) o.castShadow = v;
    for (const [o, v] of savedVis) o.visible = v;
    savedMat.clear(); savedCast.clear(); savedVis.clear();
    active = false;
    return true;
  }
  return {
    apply, restore,
    isActive: () => active,
    stats: () => (plan ? { materials: plan.mats.size, casters: plan.casters.length, hidden: plan.hide.length } : { materials: 0, casters: 0, hidden: 0 }),
  };
}

/** CSS colour from a technik system colour (number 0xRRGGBB, '#rgb', 'rgb(...)', THREE.Color) */
export function cssColor(c, fallback = '#d9a441') {
  if (typeof c === 'number' && Number.isFinite(c)) return `#${(Math.max(0, Math.floor(c)) & 0xffffff).toString(16).padStart(6, '0')}`;
  if (typeof c === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\))$/i.test(c.trim())) return c.trim();
  if (c && typeof c === 'object' && typeof c.getHexString === 'function') { try { return `#${c.getHexString()}`; } catch { /* ignore */ } }
  return fallback;
}
const vec3Of = (v) => {
  if (Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every(Number.isFinite)) return { x: v[0], y: v[1], z: v[2] };
  if (v && typeof v === 'object' && [v.x, v.y, v.z].every(Number.isFinite)) return { x: v.x, y: v.y, z: v.z };
  return null;
};
const arr3 = (v) => { const p = vec3Of(v); return p ? [p.x, p.y, p.z] : null; };

/** systems of the technik api, defaults (Wind / Elektrik / Mechanik) when missing */
export function technikSystems(api) {
  const list = api && Array.isArray(api.systems) ? api.systems.filter((s) => s && typeof s.id === 'string') : [];
  const src = list.length ? list : TECHNIK_SYSTEMS_DEFAULT;
  return src.map((s) => {
    const def = TECHNIK_SYSTEMS_DEFAULT.find((d) => d.id === s.id);
    return { id: s.id, label: String(s.label || (def && def.label) || s.id), color: cssColor(s.color, def ? def.color : '#d9a441') };
  });
}

/** camera view of a station: its own `view`, else looking at its position from the front / above */
export function stationView(st) {
  const v = st && st.view;
  const pos = v && arr3(v.pos || v.position), target = v && arr3(v.target);
  if (pos && target) return { pos, target };
  const p = st && vec3Of(st.position);
  if (!p) return null;
  return { pos: [p.x + 3.5, p.y + 3, p.z + 7], target: [p.x, p.y, p.z] };
}

/** stations in tour order: grouped by system (systems order), stable inside a system; unknown systems last */
export function technikStations(api) {
  const raw = api && Array.isArray(api.stations) ? api.stations : [];
  const order = technikSystems(api).map((s) => s.id);
  const out = [];
  raw.forEach((st, i) => {
    if (!st || typeof st !== 'object') return;
    out.push({
      id: typeof st.id === 'string' || typeof st.id === 'number' ? String(st.id) : `station-${i}`,
      system: String(st.system || ''), title: String(st.title || st.id || `Station ${i + 1}`), text: st.text ? String(st.text) : '',
      position: vec3Of(st.position), view: stationView(st), i,
    });
  });
  const rank = (s) => { const r = order.indexOf(s.system); return r < 0 ? order.length : r; };
  out.sort((a, b) => rank(a) - rank(b) || a.i - b.i);
  return out;
}

/** extra bottom-bar presets in Technik-Modus: overview + the first station (with a view) of every system */
export function technikPresets(api) {
  const out = [{ ...TECHNIK_OVERVIEW }];
  const stations = technikStations(api);
  for (const sys of technikSystems(api)) {
    const st = stations.find((s) => s.system === sys.id && s.view);
    if (st) out.push({ id: `technik-${sys.id}`, label: sys.label, pos: st.view.pos, target: st.view.target, desc: st.title, station: st.id, color: sys.color });
  }
  return out;
}

/** world point -> NDC with the camera's matrixWorldInverse / projectionMatrix elements (column-major); null if behind */
export function projectToNdc(p, view, proj) {
  const { x, y, z } = p;
  const vx = view[0] * x + view[4] * y + view[8] * z + view[12];
  const vy = view[1] * x + view[5] * y + view[9] * z + view[13];
  const vz = view[2] * x + view[6] * y + view[10] * z + view[14];
  if (!(vz < -1e-4)) return null; // at or behind the camera
  const cx = proj[0] * vx + proj[4] * vy + proj[8] * vz + proj[12];
  const cy = proj[1] * vx + proj[5] * vy + proj[9] * vz + proj[13];
  const cw = proj[3] * vx + proj[7] * vy + proj[11] * vz + proj[15];
  if (!(cw > 0)) return null;
  return { x: cx / cw, y: cy / cw, depth: -vz };
}

// ---------------------------------------------------------------------------
// Frame loop scheduling (pure; time in seconds is passed in) — used by main.js
// ---------------------------------------------------------------------------
/** after a bus event: keep rendering (glow fades, key / shutter travel) and keep updating shadows (moving casters) */
export const BUS_RENDER_HOLD = 1.0;
export const SWELL_RENDER_HOLD = 1.5;   // shutters travel at 1.5 / s
export const INPUT_RENDER_HOLD = 1.0;   // any pointer / keyboard event
export const SHADOW_HOLD = 0.45;
export const SWELL_SHADOW_HOLD = 1.0;
const SHADOW_EVENTS = new Set(['noteon', 'noteoff', 'stop', 'coupler', 'tremulant', 'piston', 'allnotesoff']);
/** { render, shadow } hold times in seconds for a bus event type */
export function busHolds(type) {
  if (type === 'swell') return { render: SWELL_RENDER_HOLD, shadow: SWELL_SHADOW_HOLD };
  return { render: BUS_RENDER_HOLD, shadow: SHADOW_EVENTS.has(type) ? SHADOW_HOLD : 0 };
}

/**
 * "Something changed" scheduler. request(seconds) from anywhere (also between frames);
 * frame(now, active) once per animation frame -> true = render (resp. update shadows) now.
 * Renders when: requested since the last frame, inside a hold window, `active`, or during the
 * first `initialFrames` frames.
 */
export function createHoldScheduler({ initialFrames = 0 } = {}) {
  let until = -Infinity;
  let flagged = false;
  let hold = 0;
  let frames = Math.max(0, initialFrames | 0);
  return {
    request(seconds = 0) { flagged = true; const s = +seconds; if (s > hold) hold = s; },
    frame(now, active = false) {
      if (flagged) { if (hold > 0) until = Math.max(until, now + hold); }
      const go = !!active || flagged || frames > 0 || now < until;
      flagged = false; hold = 0;
      if (frames > 0) frames--;
      return go;
    },
    holdUntil: () => until,
    pending: () => flagged,
  };
}

export const PIXEL_RATIO_STEPS = [2, 1.5, 1.25, 1, 0.85];
/** pixel-ratio ladder from the start value min(devicePixelRatio, 2) down to 0.85 */
export function pixelRatioLadder(dpr) {
  const cap = Math.min(Number.isFinite(dpr) && dpr > 0 ? dpr : 1, 2);
  return [cap, ...PIXEL_RATIO_STEPS.filter((s) => s < cap - 1e-6)];
}
/**
 * Adaptive resolution with hysteresis. sample(now, intervalMs, workMs, allowed) is fed with
 * consecutive rendered frames only (rAF interval, CPU work of the frame). Returns the new pixel
 * ratio when it changes, else null.
 *  down: moving average of the frame interval > downMs (22) for > downAfter (1 s)
 *  up:   average CPU work < upMs (12) and interval < upIntervalMs (17.5, i.e. vsync is held)
 *        for > upAfter (3 s); a level we had to leave again within 10 s of stepping up to it
 *        is locked for lockSeconds (30 s, doubling) – no ping-pong.
 *  allowed = false (camera preset flight) resets the timers; nothing changes then.
 */
export function createAdaptiveResolution({ devicePixelRatio = 1, downMs = 22, upMs = 12, upIntervalMs = 17.5, downAfter = 1, upAfter = 3, smoothing = 0.1, settle = 0.5, lockSeconds = 30 } = {}) {
  const ladder = pixelRatioLadder(devicePixelRatio);
  let level = 0;
  let avg = null, work = null, overSince = null, underSince = null;
  let changedAt = -Infinity, upAt = -Infinity, lock = lockSeconds;
  const lockedUntil = new Map();
  const reset = () => { overSince = null; underSince = null; };
  function change(now, to, up) {
    level = to; changedAt = now; avg = null; work = null; reset();
    if (up) upAt = now;
    return ladder[level];
  }
  return {
    ladder,
    sample(now, intervalMs, workMs = intervalMs, allowed = true) {
      if (!allowed || !Number.isFinite(intervalMs) || intervalMs <= 0) { reset(); return null; }
      if (intervalMs > 250) return null; // hitch (tab switch, GC): not representative
      avg = avg === null ? intervalMs : avg + (intervalMs - avg) * smoothing;
      const w = Number.isFinite(workMs) ? workMs : intervalMs;
      work = work === null ? w : work + (w - work) * smoothing;
      if (now - changedAt < settle) return null;
      if (avg > downMs) {
        underSince = null;
        if (overSince === null) overSince = now;
        if (now - overSince > downAfter && level < ladder.length - 1) {
          if (now - upAt < 10) { lockedUntil.set(level, now + lock); lock *= 2; }
          return change(now, level + 1, false);
        }
      } else if (avg < upIntervalMs && work < upMs) {
        overSince = null;
        if (underSince === null) underSince = now;
        if (now - underSince > upAfter && level > 0 && !(now < (lockedUntil.get(level - 1) ?? -Infinity))) return change(now, level - 1, true);
      } else reset();
      return null;
    },
    pixelRatio: () => ladder[level],
    level: () => level,
    average: () => avg,
    workAverage: () => work,
  };
}

// ---------------------------------------------------------------------------
// Note book: reference-counted note state per input source (pure)
// ---------------------------------------------------------------------------
export function createNoteBook(bus) {
  const sources = new Map();
  const counts = new Map();
  const keyOf = (midi, manual) => `${manual}:${midi}`;
  function press(source, midi, manual) {
    let held = sources.get(source);
    if (!held) sources.set(source, (held = new Map()));
    const key = keyOf(midi, manual);
    if (held.has(key)) return false;
    held.set(key, { midi, manual });
    const c = (counts.get(key) || 0) + 1;
    counts.set(key, c);
    if (c === 1) bus.emit('noteon', { midi, manual });
    return true;
  }
  function release(source, midi, manual) {
    const held = sources.get(source);
    const key = keyOf(midi, manual);
    if (!held || !held.has(key)) return false;
    held.delete(key);
    const c = (counts.get(key) || 1) - 1;
    if (c <= 0) { counts.delete(key); bus.emit('noteoff', { midi, manual }); } else counts.set(key, c);
    return true;
  }
  function releaseSource(source) {
    const held = sources.get(source);
    if (!held) return;
    for (const { midi, manual } of [...held.values()]) release(source, midi, manual);
  }
  function releaseAll(filter) { for (const s of [...sources.keys()]) if (!filter || filter(s)) releaseSource(s); }
  return {
    press, release, releaseSource, releaseAll,
    isHeld: (midi, manual) => counts.has(keyOf(midi, manual)),
    heldCount: () => counts.size,
    heldBy: (source) => [...(sources.get(source)?.values() || [])],
  };
}

// ---------------------------------------------------------------------------
// Demo: opening of J. S. Bach, Toccata d-Moll BWV 565 (public domain),
// freely arranged for Great (1), Swell (2) and pedal (4) on real stops.
// ---------------------------------------------------------------------------
export const DEMO_REGISTRATION = snap(
  [...GREAT[6], ...SWELL[7], ...ids('pedal', ['double-open-wood', 'open-wood-i', 'open-diapason-i', 'violone', 'octave-wood', 'principal', 'super-octave', 'mixture', 'trombone', 'bombard'])],
  ['swell-to-great', 'great-to-pedal', 'swell-to-pedal']);
/** piston presses during the demo (fixed pistons / reversibles, so the result is deterministic) */
export const DEMO_PISTONS = ['reversible-solo-to-great', 'bombard-piston-full-tubas', 'reversible-pedal-ophicleide'];

/** Returns [{ t, dur, midi, manual } | { t, dur: 0, piston }] sorted by t. */
export function buildDemoScore() {
  const ev = [];
  let t = 0.5;
  const add = (time, dur, midi, manual) => ev.push({ t: time, dur, midi, manual });
  const oct = (midi, step, hold = step * 0.9) => { add(t, hold, midi, MANUAL_GREAT); add(t, hold, midi - 12, MANUAL_SWELL); t += step; };
  const rest = (d) => { t += d; };
  oct(81, 0.11); oct(79, 0.11); oct(81, 1.55, 1.35); rest(0.3);
  for (const m of [79, 77, 76, 74, 73]) oct(m, 0.13);
  oct(74, 1.7, 1.45); rest(0.45);
  oct(69, 0.11); oct(67, 0.11); oct(69, 1.35, 1.15); rest(0.3);
  for (const m of [64, 65, 61]) oct(m, 0.17);
  oct(62, 1.6, 1.35); rest(0.45);
  oct(57, 0.12); oct(55, 0.12); oct(57, 1.35, 1.15); rest(0.3);
  for (const m of [55, 53, 52, 50, 49]) oct(m, 0.14);
  oct(50, 1.8, 1.5); rest(0.5);
  const pedalStart = t;
  add(pedalStart, 6.3, 38, MANUAL_PEDAL);
  const chordEnd = pedalStart + 4.5;
  const pile = [61, 64, 67, 70, 73, 76];
  const pileLow = [49, 52, 55, 58];
  pile.forEach((m, i) => add(pedalStart + 0.9 + i * 0.3, chordEnd - (pedalStart + 0.9 + i * 0.3) - 0.03, m, MANUAL_GREAT));
  pileLow.forEach((m, i) => add(pedalStart + 0.9 + i * 0.3, chordEnd - (pedalStart + 0.9 + i * 0.3) - 0.03, m, MANUAL_SWELL));
  for (const m of [62, 66, 69, 74]) add(chordEnd, 1.75, m, MANUAL_GREAT);
  for (const m of [50, 57]) add(chordEnd, 1.75, m, MANUAL_SWELL);
  t = pedalStart + 6.3 + 0.55;
  const scale = [73, 74, 76, 77, 79, 81, 82];
  for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) oct(scale[i + k], 0.09);
  for (const m of [82, 81, 79, 77, 76, 74, 73]) oct(m, 0.1);
  oct(74, 1.1, 0.95); rest(0.3);
  add(t, 1.4, 45, MANUAL_PEDAL);
  for (const m of [61, 64, 67, 69]) add(t, 1.4, m, MANUAL_GREAT);
  for (const m of [45, 52, 57]) add(t, 1.4, m, MANUAL_SWELL);
  t += 1.5;
  // final chord on full organ: Tubas via Solo to Great, Pedal Ophicleide (pistons)
  for (const id of DEMO_PISTONS) ev.push({ t: t - 0.05, dur: 0, piston: id });
  add(t, 3.4, 38, MANUAL_PEDAL);
  for (const m of [62, 65, 69, 74]) add(t, 3.4, m, MANUAL_GREAT);
  for (const m of [50, 53, 57]) add(t, 3.4, m, MANUAL_SWELL);
  ev.sort((a, b) => a.t - b.t);
  return ev;
}

/** Time-ordered timeline: at equal times note-offs, then pistons / registration changes, then note-ons. */
export function scoreToTimeline(score) {
  const tl = [];
  for (const e of score) {
    if (e.piston) { tl.push({ time: e.t, piston: e.piston, ord: 1 }); continue; }
    if (e.reg) { tl.push({ time: e.t, reg: e.reg, ord: 1 }); continue; }
    tl.push({ time: e.t, on: true, midi: e.midi, manual: e.manual, ord: 2 });
    tl.push({ time: e.t + e.dur, on: false, midi: e.midi, manual: e.manual, ord: 0 });
  }
  tl.sort((a, b) => a.time - b.time || a.ord - b.ord);
  return tl;
}

/** Built-in pieces for the demo menu. */
// The complete Toccata and Fugue BWV 565 (note data, source and compiler in pieces.js).
// Their registration also sets swell pedals; score events { reg: { on, off, swell } }
// change the registration mid-piece. Everything is restored afterwards.
// compile(opts) takes the performance options of compilePiece ({ tempo, freedom, articulation, interpretation });
// interpretations: [{ id, label }] (Spielweise: 'gemessen' | 'bisher'); performanceSource: timing credit;
// sections: [{ title, bar, at }] (marked as ticks on the seekable progress bar).
export const DEMO_PIECES = [
  ...PIECES.map((def) => ({
    id: def.id, title: def.title, subtitle: def.subtitle, composer: def.composer, dates: def.dates, source: def.source || null,
    performanceSource: def.performanceSource || null, interpretations: interpretationsOf(def),
    build: (opts) => compilePiece(def, opts).score, compile: (opts) => compilePiece(def, opts), registration: pieceRegistration(def),
    sections: (def.sections || []).map((s) => ({ title: s.title, bar: s.bar, at: s.at || 0 })),
  })),
];

// ---- performance controls of the built-in pieces (Tempo / Freiheit / Artikulation) ----------
export const PERFORMANCE_STORAGE_KEY = 'rah-orgel-interpretation';
export const PERFORMANCE_CONTROLS = [
  { id: 'tempo', label: 'Tempo', min: 50, max: 130, step: 1, title: 'Skaliert alle Tempi (100 % = Grundtempo)' },
  { id: 'freedom', label: 'Freiheit', min: 0, max: 150, step: 5, title: 'Rubato, Fermaten und Atempausen (0 % = metronomisch)' },
  { id: 'articulation', label: 'Artikulation', min: 0, max: 200, step: 5, title: 'Pausen zwischen den Tönen: links gebunden, rechts abgesetzt', lo: 'gebunden', hi: 'abgesetzt' },
];
/** {tempo, freedom, articulation} (fractions) from a storage-like object; defaults on any problem */
export function loadPerformanceOptions(storage) {
  let o = {};
  try { const s = storage && storage.getItem(PERFORMANCE_STORAGE_KEY); if (s) o = JSON.parse(s) || {}; } catch { o = {}; }
  return normalizeOptions(o);
}
export function savePerformanceOptions(storage, opts) {
  try { if (storage) storage.setItem(PERFORMANCE_STORAGE_KEY, JSON.stringify(normalizeOptions(opts))); } catch { /* quota / private mode */ }
}
/** the section ({ title, … }) a written position lies in */
export function sectionAt(sections, bar, at = 0) {
  let cur = null;
  for (const s of sections || []) if (bar > s.bar || (bar === s.bar && at >= (s.at || 0))) cur = s;
  return cur || (sections && sections[0]) || null;
}

/**
 * Demo auto-player (pure; time is passed in, in seconds).
 *   capture() -> registration snapshot;  restore(snapshot);  applyRegistration(snapshot);  pressPiston(id)
 *   applyChange({ on, off, swell }) for registration events { reg } inside a score
 * start(piece?) plays a piece { id, title, score, registration, keepRegistration, keepOnUserInput };
 * without an argument the default score / registration given here.
 * keepRegistration: the current registration is neither changed nor restored (MIDI files).
 * pause() releases every sounding note and freezes the score time; resume() presses the notes
 * that sound at that time again and continues. seekTo(t) jumps anywhere (also while paused):
 * the piece's start registration is re-applied, its registration events / pistons up to t are
 * replayed in order (keepRegistration pieces: registration untouched), then the notes sounding
 * at t are pressed (not while paused).
 */
export function createDemoPlayer({ book, capture, restore, applyRegistration, pressPiston, applyChange, onState, score = buildDemoScore(), registration = DEMO_REGISTRATION, source = 'demo' }) {
  const defaultPiece = { id: 'bwv565', title: DEMO_PIECES[0].title, score, registration };
  let piece = defaultPiece;
  let timeline = scoreToTimeline(score);
  let duration = timeline.length ? timeline[timeline.length - 1].time : 0;
  let playing = false;
  let paused = false;
  let startTime = null;
  let elapsed = 0;
  let index = 0;
  let saved = null;
  let offset = 0; // score time at startTime (start / reload in the middle of a piece)
  function load(p) {
    piece = p || defaultPiece;
    timeline = piece.timeline || scoreToTimeline(piece.score || []);
    duration = timeline.length ? timeline[timeline.length - 1].time : 0;
  }
  /** notes sounding at score time `at` (no side effects) */
  function heldAt(at) {
    const held = new Map();
    for (let i = 0; i < timeline.length && timeline[i].time <= at + 1e-6; i++) {
      const e = timeline[i];
      if (e.piston || e.reg) continue;
      const k = `${e.manual}:${e.midi}`;
      if (e.on) held.set(k, e); else held.delete(k);
    }
    return [...held.values()];
  }
  /** jump to score time `at`: registration events and pistons up to there are applied in order,
   *  notes sounding at `at` are pressed unless paused (their note-offs follow in the timeline). */
  function seek(at) {
    index = 0;
    while (index < timeline.length && timeline[index].time <= at + 1e-6) {
      const e = timeline[index++];
      if (e.piston) { if (pressPiston) pressPiston(e.piston); } else if (e.reg) { if (applyChange) applyChange(e.reg); }
    }
    if (!paused) for (const e of heldAt(at)) book.press(source, e.midi, e.manual);
    offset = at; elapsed = at; startTime = null;
  }
  /** start(piece?, { at }?) — at: score time to begin from (seconds) */
  function start(p, { at = 0 } = {}) {
    if (playing) stop();
    load(p);
    playing = true; paused = false; startTime = null; index = 0; elapsed = 0; offset = 0;
    saved = !piece.keepRegistration && capture ? capture() : null;
    if (!piece.keepRegistration && applyRegistration && piece.registration) applyRegistration(piece.registration);
    if (at > 0) seek(Math.min(at, duration));
    if (onState) onState(true, piece);
  }
  /** replace the running piece by `p` (e.g. re-compiled, or the same one for a jump) and continue
   *  at its score time `at`; all notes of the old score are released first, the saved user
   *  registration is kept. */
  function reload(p, at) {
    if (!playing) { start(p, { at }); return; }
    book.releaseSource(source);
    load(p);
    if (!piece.keepRegistration && applyRegistration && piece.registration) applyRegistration(piece.registration);
    seek(Math.max(0, Math.min(at, duration)));
    if (onState) onState(true, piece, true);
  }
  function seekTo(at) {
    if (!playing || !Number.isFinite(at)) return false;
    reload(piece, at);
    return true;
  }
  function pause() {
    if (!playing || paused) return false;
    paused = true;
    book.releaseSource(source);
    offset = elapsed; startTime = null;
    if (onState) onState(true, piece, true);
    return true;
  }
  function resume() {
    if (!playing || !paused) return false;
    paused = false;
    for (const e of heldAt(elapsed)) book.press(source, e.midi, e.manual);
    offset = elapsed; startTime = null;
    if (onState) onState(true, piece, true);
    return true;
  }
  function stop() {
    if (!playing) return;
    playing = false; paused = false;
    book.releaseSource(source);
    if (restore && saved) restore(saved);
    saved = null;
    if (onState) onState(false, piece);
  }
  function update(now) {
    if (!playing || paused) return;
    if (startTime === null) startTime = now - offset;
    const t = now - startTime;
    elapsed = t;
    while (playing && index < timeline.length && timeline[index].time <= t) {
      const e = timeline[index++];
      if (e.piston) { if (pressPiston) pressPiston(e.piston); } else if (e.reg) { if (applyChange) applyChange(e.reg); } else if (e.on) book.press(source, e.midi, e.manual);
      else book.release(source, e.midi, e.manual);
    }
    if (playing && index >= timeline.length && t > duration + 0.4) stop();
  }
  return {
    start, stop, update, reload, seekTo, pause, resume,
    togglePause: () => (paused ? resume() : pause()),
    toggle: (p) => (playing ? stop() : start(p)),
    /** current score time (s) */
    time: () => elapsed,
    isPlaying: () => playing,
    isPaused: () => playing && paused,
    piece: () => piece,
    stopsOnUserInput: () => playing && !piece.keepOnUserInput,
    progress: () => ({ elapsed: Math.min(elapsed, duration), duration, fraction: duration ? Math.min(1, elapsed / duration) : 0 }),
    get duration() { return duration; },
    get timeline() { return timeline; },
  };
}

/** A parsed + mapped MIDI file as a demo piece (plays on the current registration). */
export function midiPiece(name, mapped) {
  return { id: 'midi-file', title: name, score: mapped.score, registration: null, keepRegistration: true, keepOnUserInput: true, notices: mapped.notices || [] };
}

// ---------------------------------------------------------------------------
// Search (pure)
// ---------------------------------------------------------------------------
const fold = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’`´]/g, "'").replace(/′/g, '');
const SEARCH_INDEX = [
  ...STOPS.map((s) => ({
    type: 'stop', id: s.id, number: s.number, order: 0,
    label: `${s.number} · ${stopLabel(s)} · ${DIV_LABEL[s.division]}`,
    words: fold([s.name, s.pitch, pitchLabel(s), DIV_ALIASES[s.division], FAMILY_DE[s.family] || '', s.derived ? s.derived.kind + ' abgeleitet' : '', s.celeste ? 'schwebung celeste' : ''].join(' ')).split(/[\s,()·/-]+/).filter(Boolean)
      .concat(s.pitch ? [fold(s.pitch)] : []),
    name: fold(s.name),
  })),
  ...COUPLERS.map((c) => ({ type: 'coupler', id: c.id, order: 1, label: `Koppel ${c.number} · ${c.name}`, words: fold(`${c.name} koppel coupler ${c.number} ${c.kind}`).split(/[\s,()·/-]+/).filter(Boolean), name: fold(c.name) })),
  ...ACCESSORIES.map((a) => ({
    type: a.kind === 'tremulant' ? 'tremulant' : a.kind === 'swell-pedal' ? 'swell' : 'piston', id: a.id, order: 2,
    label: accessoryLabel(a), words: fold(`${accessoryLabel(a)} ${a.name} ${a.kind} ${a.division ? DIV_ALIASES[a.division] : ''} kolben`).split(/[\s,()·/-]+/).filter(Boolean), name: fold(accessoryLabel(a)),
  })),
];

/** Returns up to `limit` hits [{ type, id, label }] for a query (name, pitch, division, number). */
export function searchControls(query, limit = 8) {
  const q = fold(query || '').trim();
  if (!q) return [];
  if (/^\d+$/.test(q)) {
    const n = +q;
    const exact = STOP_BY_NUMBER.get(n);
    const rest = SEARCH_INDEX.filter((e) => e.type === 'stop' && e.number !== n && String(e.number).startsWith(q));
    return [...(exact ? [SEARCH_INDEX.find((e) => e.id === exact.id)] : []), ...rest].slice(0, limit).map(({ type, id, label }) => ({ type, id, label }));
  }
  const tokens = q.split(/\s+/).filter(Boolean);
  const hits = [];
  for (const e of SEARCH_INDEX) {
    let score = 0;
    let ok = true;
    for (const tk of tokens) {
      let best = 0;
      if (e.name.startsWith(tk)) best = 4;
      for (const w of e.words) {
        if (w === tk) best = Math.max(best, 3);
        else if (w.startsWith(tk)) best = Math.max(best, 2);
      }
      if (!best && tk.length >= 3 && e.name.includes(tk)) best = 1;
      if (!best) { ok = false; break; }
      score += best;
    }
    if (ok) hits.push({ e, score });
  }
  hits.sort((a, b) => b.score - a.score || a.e.order - b.e.order || (a.e.number || 0) - (b.e.number || 0));
  return hits.slice(0, limit).map(({ e }) => ({ type: e.type, id: e.id, label: e.label }));
}

// ---------------------------------------------------------------------------
// Panel layout (pure): every stop, coupler and accessory has exactly one home
// ---------------------------------------------------------------------------
const accOf = (pred) => ACCESSORIES.filter(pred).map((a) => ({ kind: a.kind === 'tremulant' ? 'tremulant' : a.kind === 'swell-pedal' ? 'swell' : 'piston', id: a.id }));
/**
 * Register sheet layout: the seven divisions (stops + tremulant) first; everything else in
 * sections marked `advanced` (shown under "Erweitert"). Every stop, coupler and accessory has
 * exactly one home.
 */
export const PANEL_LAYOUT = (() => {
  const tabs = [];
  const DIVS = ['pedal', 'choir', 'orchestral', 'great', 'swell', 'solo', 'bombard'];
  for (const div of DIVS) {
    const groups = [{ label: 'Register', items: stopsOfDivision(div).map((s) => ({ kind: 'stop', id: s.id })) }];
    const trem = accOf((a) => a.kind === 'tremulant' && a.division === div);
    if (trem.length) groups.push({ label: 'Tremulant', items: trem });
    tabs.push({ id: div, label: DIV_LABEL[div], title: DIV_DE[div], groups });
  }
  const cg = [];
  for (const [man, label] of [[4, 'zum Pedal'], [0, 'zum Choir / Orchestral'], [1, 'zum Great'], [2, 'zum Swell'], [3, 'zum Solo / Bombard']]) {
    cg.push({ label: `Koppeln ${label}`, items: COUPLERS.filter((c) => c.to === man).map((c) => ({ kind: 'coupler', id: c.id })) });
  }
  cg.push({ label: 'Wechselkolben', items: accOf((a) => (a.kind === 'reversible-piston' || a.kind === 'reversible-toe-piston') && a.id !== 'reversible-pedal-ophicleide') });
  tabs.push({ id: 'koppeln', advanced: true, label: 'Koppeln', title: 'Koppeln und Wechselkolben', groups: cg });
  const kg = [];
  for (const div of DIVS) {
    const items = accOf((a) => ((a.kind === 'piston' || (a.kind === 'toe-piston' && !a.duplicates)) && a.division === div)
      || (a.kind === 'cancel' && ((a.division === div) || (a.manual !== undefined && MANUAL_LABELS[a.manual].toLowerCase() === div)))
      || (div === 'pedal' && a.id === 'reversible-pedal-ophicleide'));
    if (items.length) kg.push({ label: div === 'pedal' ? 'Pedal: Fußtritte & Kolben' : DIV_LABEL[div], items });
  }
  tabs.push({ id: 'kolben', advanced: true, label: 'Kolben der Werke', title: 'Divisionalkolben, feste Kolben und Auslöser', groups: kg });
  tabs.push({
    id: 'spielhilfen', advanced: true, label: 'Generalkolben & Setzer', title: 'Generalkolben, Setzer, Sequenzer, Umschalter',
    groups: [
      { label: 'Generalkolben', items: accOf((a) => a.kind === 'general-piston') },
      { label: 'General-Fußtritte', items: accOf((a) => a.kind === 'toe-piston' && a.duplicates) },
      { label: 'Setzer & Sequenzer', items: accOf((a) => ['setter', 'general-cancel', 'combination', 'sequencer'].includes(a.kind) || (a.kind === 'rocker-tablet' && a.action)) },
      { label: 'Umschalter', items: accOf((a) => (a.kind === 'rocker-tablet' && !a.action) || a.kind === 'ventil') },
    ],
  });
  tabs.push({ id: 'schweller', advanced: true, label: 'Schwelltritte', title: 'Schwelltritte (Schwellkästen)', groups: [{ label: 'Schwelltritte', items: SWELL_IDS.map((id) => ({ kind: 'swell', id })) }] });
  return tabs;
})();

// ---------------------------------------------------------------------------
// Helmholtz note names (German)
// ---------------------------------------------------------------------------
const NOTE_NAMES = ['c', 'cis', 'd', 'dis', 'e', 'f', 'fis', 'g', 'gis', 'a', 'b', 'h'];
export function noteName(midi) {
  const n = NOTE_NAMES[((midi % 12) + 12) % 12];
  const o = Math.floor(midi / 12) - 4; // 48 -> c (o = 0)
  if (o < 0) return n[0].toUpperCase() + n.slice(1) + (o < -1 ? '₁' : '');
  return n + ['', '′', '″', '‴', '⁗', '⁵'][o];
}

// ---------------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------------
// Layout: ONE app bar (top on desktop, bottom tab bar on phones <= 640 px) with three
// actions — Register, Ansicht, Technik — and a "?" (Hilfe); each opens ONE sheet at a time
// (side sheet right; bottom sheet on portrait phones). Playing and listening are not modes:
// the persistent "Spielleiste" in the bottom dock holds both (▶ / ⏸, stop, seekable bar,
// manual, on-screen keyboard, "Zum Spieltisch" camera shortcut, "Mehr" panel). The dock
// stacks: key legend (first run), "Mehr" panel, Spielleiste, on-screen keyboard — one
// column, so nothing overlaps. The Spielleiste can be minimised to a pill.
const CSS = `
#ui > .rah-root {
  --gold: #d9a441; --gold-hi: #f3d48c; --ink: #f0e6d2; --muted: rgba(240, 230, 210, 0.76); --faint: rgba(240, 230, 210, 0.6);
  --bg: rgba(16, 11, 8, 0.94); --bg-2: rgba(44, 30, 20, 0.72); --line: rgba(217, 164, 65, 0.3); --line-hi: rgba(217, 164, 65, 0.75);
  --dark-ink: #1a0f08; --r: 12px;
  --safe-t: env(safe-area-inset-top, 0px); --safe-b: env(safe-area-inset-bottom, 0px); --safe-l: env(safe-area-inset-left, 0px); --safe-r: env(safe-area-inset-right, 0px);
  --bar-h: calc(56px + var(--safe-t)); --dock-h: 0px; --sheet-w: min(380px, calc(100vw - 32px)); --tap: 40px; --kw: 36px;
  position: absolute; inset: 0; pointer-events: none;
  font: 14px/1.45 system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; color: var(--ink);
  -webkit-user-select: none; user-select: none; -webkit-tap-highlight-color: transparent;
}
.rah-root * { box-sizing: border-box; }
.rah-root [hidden] { display: none !important; }
.rah-root button { font: inherit; color: inherit; cursor: pointer; margin: 0; }
.rah-root :focus { outline: none; }
.rah-root :focus-visible { outline: 2px solid var(--gold-hi); outline-offset: 2px; }
.rah-root h2, .rah-root h3 { font-family: 'Cormorant Garamond', 'EB Garamond', Georgia, 'Times New Roman', serif; font-weight: 400; margin: 0; color: var(--gold-hi); }
.rah-root h2 { font-size: 20px; line-height: 24px; }
.rah-root h3 { font-size: 16px; line-height: 24px; margin: 16px 0 8px; }
.rah-glass { pointer-events: auto; background: var(--bg); border: 1px solid var(--line); box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5); -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); }
.rah-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.rah-ico { width: 20px; height: 20px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.rah-ico.rah-fill { fill: currentColor; stroke: none; }

/* ---- buttons */
.rah-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: var(--tap); padding: 8px 16px; border-radius: 8px; background: var(--bg-2); border: 1px solid var(--line); font-size: 14px; color: var(--ink); white-space: nowrap; transition: background 0.15s, border-color 0.15s, color 0.15s; }
.rah-btn:hover { border-color: var(--line-hi); color: var(--gold-hi); }
.rah-btn[aria-pressed="true"], .rah-btn.rah-primary { background: var(--gold); border-color: var(--gold); color: var(--dark-ink); }
.rah-btn.rah-primary:hover { background: var(--gold-hi); color: var(--dark-ink); }
.rah-btn:disabled { opacity: 0.55; cursor: default; }
.rah-btn.rah-big { min-height: 48px; font-size: 16px; padding: 8px 24px; width: 100%; }
.rah-btn.rah-icon { padding: 8px; min-width: var(--tap); }
.rah-chip { min-height: 36px; padding: 6px 12px; border-radius: 999px; }
.rah-switch { display: flex; align-items: center; justify-content: space-between; gap: 16px; width: 100%; min-height: 48px; padding: 8px 12px; border-radius: 8px; background: var(--bg-2); border: 1px solid var(--line); text-align: left; }
.rah-switch::after { content: ''; flex: none; width: 40px; height: 24px; border-radius: 12px; background: rgba(240, 230, 210, 0.22) radial-gradient(circle at 12px 12px, var(--ink) 8px, transparent 8.5px) no-repeat; transition: background-position 0.15s; }
.rah-switch[aria-checked="true"]::after { background: var(--gold) radial-gradient(circle at 28px 12px, var(--dark-ink) 8px, transparent 8.5px) no-repeat; }
.rah-switch small { display: block; font-size: 12px; color: var(--muted); }
.rah-slider { display: grid; grid-template-columns: minmax(88px, 34%) 1fr 48px; align-items: center; gap: 8px; min-height: var(--tap); font-size: 14px; color: var(--muted); }
.rah-slider output { font-size: 12px; text-align: right; font-variant-numeric: tabular-nums; color: var(--muted); }
.rah-root input[type="range"] { width: 100%; min-width: 0; height: 32px; margin: 0; accent-color: var(--gold); cursor: pointer; background: transparent; }
.rah-note { margin: 8px 0 0; font-size: 12px; color: var(--muted); }

/* ---- app bar: top on desktop / tablet */
.rah-appbar { position: absolute; z-index: 7; left: 0; right: 0; top: 0; height: var(--bar-h); padding: var(--safe-t) max(16px, var(--safe-r)) 0 max(16px, var(--safe-l)); display: flex; align-items: center; justify-content: space-between; gap: 16px; border-width: 0 0 1px; border-radius: 0; }
.rah-brand { margin: 0; min-width: 0; font: 400 16px/24px 'Cormorant Garamond', 'EB Garamond', Georgia, 'Times New Roman', serif; letter-spacing: 0.06em; color: #f3e3bd; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rah-brand b { font-weight: 400; color: var(--gold); }
.rah-nav { display: flex; align-items: center; gap: 4px; flex: none; }
.rah-act { position: relative; display: inline-flex; align-items: center; gap: 8px; min-height: 40px; padding: 8px 12px; border-radius: 8px; background: none; border: 1px solid transparent; font-size: 14px; color: var(--muted); white-space: nowrap; }
.rah-act:hover { color: var(--gold-hi); background: rgba(217, 164, 65, 0.1); }
.rah-act[aria-expanded="true"], .rah-act[aria-pressed="true"] { color: var(--dark-ink); background: var(--gold); }
.rah-act.rah-on::after { content: ''; position: absolute; top: 2px; right: 2px; width: 8px; height: 8px; border-radius: 50%; background: var(--gold-hi); box-shadow: 0 0 0 2px var(--bg); }
.rah-act[aria-expanded="true"].rah-on::after { background: var(--dark-ink); }
.rah-act.rah-q { padding: 8px; min-width: 40px; justify-content: center; border-color: var(--line); border-radius: 50%; margin-left: 4px; }
@media (min-width: 641px) and (max-width: 899px) {
  .rah-act:not(.rah-q) { flex-direction: column; gap: 2px; padding: 4px 8px; min-width: 64px; font-size: 12px; line-height: 16px; }
  .rah-brand { font-size: 14px; }
}
@media (min-width: 641px) and (max-height: 500px) {
  #ui > .rah-root { --bar-h: calc(48px + var(--safe-t)); }
  .rah-act:not(.rah-q) { flex-direction: row; min-height: 36px; padding: 4px 8px; font-size: 12px; }
}

/* ---- sheets: side sheet (desktop, tablets, landscape phones) */
.rah-sheet { position: absolute; z-index: 6; top: calc(var(--bar-h) + 8px); right: max(8px, var(--safe-r)); bottom: calc(8px + var(--safe-b)); width: var(--sheet-w); display: flex; flex-direction: column; border-radius: var(--r); overflow: hidden; }
.rah-sheet-head { flex: none; display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 16px; border-bottom: 1px solid var(--line); touch-action: none; }
.rah-sheet-head > div { flex: 1 1 auto; min-width: 0; }
.rah-sheet-head small { display: block; font-size: 12px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rah-sheet-head small b { font-weight: 400; color: var(--gold-hi); }
.rah-handle { display: none; }
.rah-close { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 40px; height: 40px; border-radius: 50%; background: none; border: 1px solid transparent; font-size: 20px; line-height: 1; color: var(--muted); }
.rah-close:hover { color: var(--gold-hi); border-color: var(--line); }
.rah-sheet-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; touch-action: pan-y; padding: 8px 16px 24px; }
.rah-sec { margin-top: 16px; }
.rah-sec:first-child { margin-top: 8px; }
.rah-root .rah-sec-h { margin: 0 0 8px; font: 600 12px/16px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; letter-spacing: 0.12em; text-transform: uppercase; color: var(--gold); }
.rah-stack { display: flex; flex-direction: column; gap: 8px; }
.rah-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }

/* ---- dock: legend, "Mehr" panel, Spielleiste, on-screen keyboard (one column) */
.rah-dock { position: absolute; z-index: 5; left: max(16px, var(--safe-l)); right: max(16px, var(--safe-r)); bottom: calc(16px + var(--safe-b)); max-width: 1120px; margin: 0 auto; display: flex; flex-direction: column; gap: 8px; pointer-events: none; }
.rah-dock > * { pointer-events: auto; border-radius: var(--r); }
.rah-root[data-sheet] .rah-dock { right: calc(var(--sheet-w) + 24px + var(--safe-r)); }

/* legend for the computer keyboard (first run on devices with a hardware keyboard) */
.rah-legend { display: flex; align-items: center; gap: 16px; padding: 8px 8px 8px 16px; font-size: 12px; color: var(--muted); }
.rah-legend p { margin: 0; flex: 1 1 auto; }
.rah-root kbd { display: inline-block; min-width: 20px; padding: 0 4px; margin: 0 1px; border-radius: 4px; border: 1px solid var(--line); background: #120b08; font: 12px/18px ui-monospace, Menlo, Consolas, monospace; text-align: center; color: var(--ink); }

/* Spielleiste: one grid; its areas are rearranged by width (container queries) and for low screens */
.rah-sl { container: rah-sl / inline-size; padding: 6px 8px; }
.rah-sl-grid { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto auto auto auto auto; grid-template-areas: "pp ti st man kb con more min" "sk sk sk sk sk sk sk sk"; align-items: center; column-gap: 8px; }
.rah-sl .rah-btn { padding: 8px 12px; }
.rah-sl .rah-btn.rah-icon { padding: 8px; }
.rah-sl-pp { grid-area: pp; position: relative; width: var(--tap); height: var(--tap); padding: 0 !important; border-radius: 50%; background: var(--gold); border-color: var(--gold); color: var(--dark-ink); }
.rah-sl-pp:hover { background: var(--gold-hi); border-color: var(--gold-hi); color: var(--dark-ink); }
.rah-sl-pp.rah-on::after, .rah-sl-pill.rah-on .rah-pill-ico::after { content: ''; position: absolute; top: -2px; right: -2px; width: 10px; height: 10px; border-radius: 50%; background: #f3e3bd; box-shadow: 0 0 0 2px #120b08; }
.rah-sl-pp.rah-pulse { animation: rah-pulse 1.5s ease-out 3; }
@keyframes rah-pulse { 0% { box-shadow: 0 0 0 0 rgba(243, 212, 140, 0.95); } 100% { box-shadow: 0 0 0 18px rgba(243, 212, 140, 0); } }
.rah-sl-title { grid-area: ti; min-width: 0; line-height: 18px; }
.rah-sl-title b { display: block; font-weight: 400; color: var(--gold-hi); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rah-sl-title small { display: block; font-size: 12px; line-height: 16px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rah-sl-stop { grid-area: st; }
.rah-sl-man { grid-area: man; }
.rah-sl-kb { grid-area: kb; } .rah-sl-con { grid-area: con; } .rah-sl-more { grid-area: more; } .rah-sl-min { grid-area: min; }
.rah-sl-more[aria-expanded="true"] { background: var(--gold); border-color: var(--gold); color: var(--dark-ink); }
.rah-sl .rah-sl-min { min-width: 32px; padding: 8px 4px; background: none; border-color: transparent; color: var(--muted); }
.rah-sl-seekrow { grid-area: sk; display: flex; align-items: center; gap: 12px; padding: 0 4px; }
.rah-sl-seekrow .rah-seek { flex: 1 1 auto; min-width: 0; }
.rah-sl-time { flex: none; font-size: 12px; font-variant-numeric: tabular-nums; color: var(--muted); }
.rah-sl .rah-seg { flex: none; }
.rah-sl .rah-seg button { min-height: var(--tap); padding: 4px 10px; }
.rah-sl .rah-seg kbd { display: none; }
.rah-seg .rah-short { display: none; }
/* minimised: a small pill restores bar + keyboard */
.rah-sl-pill { position: absolute; z-index: 5; left: 50%; transform: translateX(-50%); bottom: calc(16px + var(--safe-b)); display: inline-flex; align-items: center; gap: 8px; min-height: 40px; padding: 4px 16px 4px 4px; border-radius: 999px; font-size: 14px; color: var(--ink); }
.rah-sl-pill:hover { color: var(--gold-hi); border-color: var(--line-hi); }
.rah-pill-ico { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 50%; background: var(--gold); color: var(--dark-ink); }
.rah-pill-ico .rah-ico { width: 16px; height: 16px; }
.rah-root[data-sheet] .rah-sl-pill { left: calc((100vw - var(--sheet-w) - 16px) / 2); }

/* "Mehr" panel (expands the Spielleiste upward) */
.rah-more { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 24px; padding: 12px 16px; max-height: min(52vh, 440px); overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; }
.rah-more-col { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.rah-more .rah-sec-h { margin: 0; }
.rah-more .rah-quick { grid-template-columns: repeat(5, minmax(0, 1fr)); }
.rah-more .rah-quick .rah-btn { min-height: var(--tap); padding: 4px; font-size: 13px; }
.rah-more .rah-row { flex-wrap: nowrap; }
.rah-pieces { display: flex; flex-wrap: wrap; gap: 8px; }
.rah-pieces .rah-btn { min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.rah-more .rah-interp { padding: 0; }
@media (max-width: 760px) { .rah-more { grid-template-columns: minmax(0, 1fr); } }

/* seekable progress bar (role=slider) */
.rah-seek { grid-area: sk; position: relative; height: 48px; cursor: pointer; touch-action: none; border-radius: 4px; }
.rah-seek-track { position: absolute; left: 0; right: 0; top: 14px; height: 6px; border-radius: 3px; background: rgba(217, 164, 65, 0.22); overflow: hidden; }
.rah-seek-fill { display: block; height: 100%; width: 0; background: var(--gold); }
.rah-seek-thumb { position: absolute; top: 9px; left: 0; width: 16px; height: 16px; margin-left: -8px; border-radius: 50%; background: #f3e3bd; border: 2px solid var(--gold); box-shadow: 0 1px 4px rgba(0, 0, 0, 0.6); pointer-events: none; }
.rah-seek:hover .rah-seek-thumb, .rah-seek.rah-drag .rah-seek-thumb { transform: scale(1.15); }
.rah-seek-tick { position: absolute; top: 10px; width: 2px; height: 14px; margin-left: -1px; background: var(--gold-hi); border-radius: 1px; pointer-events: none; }
.rah-seek-lbl { position: absolute; top: 28px; transform: translateX(-50%); font-size: 12px; line-height: 16px; color: var(--muted); white-space: nowrap; pointer-events: none; }
.rah-seek-lbl.rah-l { transform: none; } .rah-seek-lbl.rah-r { transform: translateX(-100%); }
.rah-seek-tip { position: absolute; bottom: 40px; transform: translateX(-50%); padding: 4px 8px; border-radius: 6px; background: #0b0705; border: 1px solid var(--line-hi); font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; pointer-events: none; }
.rah-seek:focus-visible { outline-offset: 0; }
.rah-disclose { display: inline-flex; align-items: center; gap: 8px; min-height: 32px; padding: 4px 0; background: none; border: 0; font-size: 14px; color: var(--muted); }
.rah-disclose::after { content: '▾'; transition: transform 0.15s; }
.rah-disclose[aria-expanded="true"]::after { transform: rotate(180deg); }
.rah-disclose:hover { color: var(--gold-hi); }
.rah-interp .rah-slider small { font-size: 12px; color: var(--faint); }
.rah-interp .rah-seg button { white-space: normal; line-height: 1.2; }

/* narrower bars: icon-only buttons; phones: two lines, compact seek bar */
@container rah-sl (max-width: 979px) {
  .rah-sl .rah-lbl { display: none; }
  .rah-sl .rah-sl-kb, .rah-sl .rah-sl-con, .rah-sl .rah-sl-more { min-width: var(--tap); padding: 8px; }
}
@container rah-sl (max-width: 599px) {
  .rah-sl-grid { grid-template-columns: auto minmax(0, 1fr) auto auto auto; grid-template-areas: "pp ti st more min" "man man man kb con" "sk sk sk sk sk"; column-gap: 6px; }
  .rah-sl-man, .rah-sl-kb, .rah-sl-con { margin-top: 4px; }
  .rah-sl .rah-seg button { padding: 4px 2px; font-size: 13px; }
  .rah-sl .rah-seek { height: 32px; }
  .rah-sl .rah-seek-track { top: 13px; } .rah-sl .rah-seek-thumb { top: 8px; } .rah-sl .rah-seek-tick { top: 9px; }
  .rah-sl .rah-seek-lbl { display: none; }
  .rah-sl .rah-seek-tip { bottom: 30px; }
  .rah-root[data-osk] .rah-sl .rah-seek { height: 24px; }
  .rah-root[data-osk] .rah-sl .rah-seek-track { top: 9px; } .rah-root[data-osk] .rah-sl .rah-seek-thumb { top: 4px; } .rah-root[data-osk] .rah-sl .rah-seek-tick { top: 5px; }
}

/* on-screen keyboard */
.rah-osk { padding: 6px; }
.rah-osk-map { position: relative; height: 16px; margin-bottom: 6px; border-radius: 4px; touch-action: none; cursor: grab; background: repeating-linear-gradient(90deg, rgba(240, 230, 210, 0.5) 0 2px, rgba(240, 230, 210, 0.18) 2px 4px); }
.rah-osk-win { position: absolute; top: -2px; bottom: -2px; border: 2px solid var(--gold-hi); border-radius: 4px; background: rgba(217, 164, 65, 0.25); pointer-events: none; }
.rah-osk-keys { position: relative; height: 128px; overflow: hidden; touch-action: none; border-radius: 0 0 8px 8px; }
.rah-osk-inner { position: relative; height: 100%; }
.rah-osk-w, .rah-osk-b { position: absolute; top: 0; }
.rah-osk-w { bottom: 0; width: var(--kw); border: 1px solid #5e4c37; border-top: 0; border-radius: 0 0 6px 6px; background: linear-gradient(#f7f0e1, #e4d7bb); display: flex; align-items: flex-end; justify-content: center; padding-bottom: 6px; font-size: 12px; color: #5e4c37; }
.rah-osk-b { z-index: 1; height: 60%; width: calc(var(--kw) * 0.62); border-radius: 0 0 4px 4px; background: linear-gradient(#2c2017, #0e0907); border: 1px solid #000; box-shadow: 0 2px 3px rgba(0, 0, 0, 0.5); }
.rah-osk-w.rah-down { background: linear-gradient(#f3d48c, #d9a441); }
.rah-osk-b.rah-down { background: linear-gradient(#b8862f, #7a561a); }
.rah-osk-w.rah-out, .rah-osk-b.rah-out { opacity: 0.35; }
.rah-osk.rah-pedal { --kw: 44px; }
.rah-osk.rah-pedal .rah-osk-keys { height: 96px; }
.rah-osk.rah-pedal .rah-osk-w { background: linear-gradient(#e8cf9e, #c9a56a); border-radius: 0 0 4px 4px; }
.rah-osk.rah-pedal .rah-osk-b { height: 50%; }
.rah-osk.rah-pedal .rah-osk-w.rah-down { background: linear-gradient(#f3d48c, #d9a441); }
.rah-seg { display: flex; flex: 1 1 auto; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }
.rah-seg button { flex: 1 1 0; min-width: 0; min-height: 44px; padding: 4px 8px; white-space: nowrap; background: var(--bg-2); border: 0; border-left: 1px solid var(--line); font-size: 14px; color: var(--ink); }
.rah-seg button:first-child { border-left: 0; }
.rah-seg button[aria-pressed="true"] { background: var(--gold); color: var(--dark-ink); }
.rah-seg kbd { margin-right: 4px; opacity: 0.8; }
.rah-seg button[aria-pressed="true"] kbd { background: transparent; color: var(--dark-ink); border-color: rgba(26, 15, 8, 0.4); }
.rah-sheet .rah-seg kbd { display: none; }
.rah-oct { display: inline-flex; align-items: center; gap: 4px; font-size: 14px; }
.rah-oct b { min-width: 32px; text-align: center; font-weight: 400; color: var(--gold-hi); }
.rah-pb-swell { display: inline-flex; align-items: center; gap: 8px; min-width: 0; flex: 1 1 160px; font-size: 12px; color: var(--muted); }
.rah-pb-swell input { flex: 1 1 auto; }
.rah-pb-swell output { width: 40px; flex: none; white-space: nowrap; text-align: right; font-variant-numeric: tabular-nums; }
.rah-midi small { font-size: 12px; color: var(--muted); }

/* start card */
.rah-start { position: absolute; z-index: 10; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(360px, calc(100vw - 32px)); padding: 24px; border-radius: 16px; text-align: center; }
.rah-start p { margin: 8px 0 16px; color: var(--muted); }
/* toast (status) */
.rah-toast { position: absolute; z-index: 9; left: 50%; top: calc(var(--bar-h) + 16px); transform: translateX(-50%); max-width: min(480px, calc(100vw - 32px)); padding: 8px 16px; border-radius: 999px; font-size: 14px; text-align: center; color: var(--gold-hi); transition: opacity 0.3s; }
.rah-toast.rah-gone { opacity: 0; visibility: hidden; }
.rah-toast.rah-err { color: #ffb4a4; border-color: #e48a78; border-radius: 12px; }
.rah-root[data-sheet] .rah-toast { left: calc((100vw - var(--sheet-w) - 16px) / 2); }

/* tooltip over 3D controls */
.rah-tip { position: fixed; z-index: 8; pointer-events: none; max-width: 300px; padding: 4px 8px; font-size: 12px; line-height: 1.4; color: var(--ink); background: rgba(10, 6, 4, 0.94); border: 1px solid var(--line-hi); border-radius: 6px; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.6); white-space: pre-line; }
.rah-tip b { font-weight: 400; color: var(--gold-hi); }

/* drag & drop */
.rah-drop { position: absolute; inset: 0; z-index: 20; pointer-events: none; display: flex; align-items: center; justify-content: center; background: rgba(10, 6, 4, 0.6); border: 3px dashed rgba(243, 212, 140, 0.8); }
.rah-drop-box { display: flex; flex-direction: column; gap: 8px; align-items: center; padding: 24px; border-radius: 12px; background: var(--bg); border: 1px solid var(--gold); text-align: center; }
.rah-drop-box b { font-weight: 400; font-size: 20px; color: var(--gold-hi); }
.rah-drop-box span { color: var(--muted); }

/* ---- Register */
.rah-search { position: relative; }
.rah-search input { width: 100%; min-height: var(--tap); padding: 8px 12px; font: inherit; font-size: 16px; color: var(--ink); background: rgba(0, 0, 0, 0.35); border: 1px solid var(--line); border-radius: 8px; -webkit-user-select: text; user-select: text; }
.rah-search input::placeholder { color: var(--faint); }
.rah-results { list-style: none; margin: 4px 0 0; padding: 4px; max-height: 240px; overflow-y: auto; background: rgba(10, 6, 4, 0.98); border: 1px solid var(--line); border-radius: 8px; }
.rah-results li { min-height: 40px; padding: 8px; font-size: 14px; border-radius: 6px; cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.rah-results li[aria-selected="true"], .rah-results li:hover { background: rgba(217, 164, 65, 0.22); }
.rah-results li .rah-on { color: var(--gold-hi); font-size: 12px; }
.rah-quick { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
.rah-quick .rah-btn { padding: 8px 4px; min-height: 48px; }
.rah-mans { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 0; }
.rah-tabs { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 8px; }
.rah-tab { min-height: 36px; padding: 4px 12px; border-radius: 999px; background: none; border: 1px solid var(--line); font-size: 14px; color: var(--muted); }
.rah-tab[aria-selected="true"] { color: var(--dark-ink); background: var(--gold); border-color: var(--gold); }
.rah-tab .rah-badge { margin-left: 4px; font-size: 12px; }
.rah-group { margin-top: 8px; }
.rah-group-h { margin: 0 0 8px; font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted); }
.rah-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.rah-ctl { position: relative; display: grid; grid-template-columns: 16px minmax(0, 1fr); grid-template-rows: auto auto; column-gap: 8px; align-items: center; min-height: 48px; padding: 4px 8px; text-align: left; background: var(--bg-2); border: 1px solid rgba(217, 164, 65, 0.22); border-radius: 8px; transition: background 0.15s, border-color 0.15s; }
.rah-ctl:hover { border-color: var(--line-hi); }
.rah-ctl .rah-k { grid-row: 1 / span 2; width: 16px; height: 16px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #4a3324, #1c120c 72%); border: 1px solid rgba(217, 164, 65, 0.5); }
.rah-ctl .rah-n { font-size: 14px; line-height: 18px; color: var(--ink); overflow: hidden; overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; }
.rah-ctl .rah-p { font-size: 12px; line-height: 16px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rah-ctl .rah-p i { font-style: normal; }
.rah-ctl.rah-reed .rah-n { color: #f0a594; }
.rah-ctl[aria-pressed="true"] { background: rgba(217, 164, 65, 0.24); border-color: var(--gold); }
.rah-ctl[aria-pressed="true"] .rah-k { background: radial-gradient(circle at 35% 30%, #fffaf0, #e6d3a8 62%, #b89a5e); border-color: var(--gold); box-shadow: 0 0 8px rgba(217, 164, 65, 0.7); }
.rah-ctl[aria-pressed="true"] .rah-n { color: #fff3d6; }
.rah-ctl.rah-piston .rah-k { border-radius: 4px; }
.rah-ctl.rah-flash { animation: rah-flash 0.6s ease-out; }
@keyframes rah-flash { 0% { box-shadow: 0 0 0 3px rgba(243, 212, 140, 0.9); } 100% { box-shadow: 0 0 0 0 rgba(243, 212, 140, 0); } }
.rah-armed .rah-ctl.rah-piston[data-adjustable="1"] { border-color: #e48a78; }
.rah-adv, .rah-fold { margin-top: 16px; border-top: 1px solid var(--line); }
.rah-adv > summary, .rah-fold > summary { display: flex; align-items: center; justify-content: space-between; min-height: 48px; cursor: pointer; list-style: none; font-size: 16px; color: var(--gold-hi); }
.rah-adv > summary::-webkit-details-marker, .rah-fold > summary::-webkit-details-marker { display: none; }
.rah-adv > summary::after, .rah-fold > summary::after { content: '▾'; color: var(--gold); transition: transform 0.15s; }
.rah-adv[open] > summary::after, .rah-fold[open] > summary::after { transform: rotate(180deg); }
.rah-adv > summary small { margin-left: 8px; font-size: 12px; color: var(--muted); }
.rah-adv .rah-fold { margin-top: 0; }
.rah-adv .rah-fold > summary { font-size: 14px; color: var(--ink); }

/* ---- Ansicht */
.rah-views { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.rah-view { display: flex; flex-direction: column; align-items: flex-start; gap: 0; min-height: 56px; padding: 8px 12px; text-align: left; border-radius: 8px; background: var(--bg-2); border: 1px solid var(--line); border-left: 3px solid var(--sys, var(--line)); }
.rah-view:hover { border-color: var(--line-hi); }
.rah-view b { font-weight: 400; color: var(--ink); }
.rah-view small { font-size: 12px; line-height: 16px; color: var(--muted); }

/* ---- Hilfe */
.rah-help-body p, .rah-help-body li, .rah-help-body dd { color: var(--muted); }
.rah-help-body p { margin: 0 0 8px; }
.rah-help-body ul { margin: 0 0 8px; padding-left: 20px; }
.rah-help-body dl { display: grid; grid-template-columns: auto 1fr; gap: 8px 16px; margin: 0 0 16px; }
.rah-help-body dt { color: var(--gold-hi); }
.rah-help-body dd { margin: 0; }
.rah-help-body a { color: var(--gold-hi); text-underline-offset: 2px; }
.rah-help-body small { font-size: 12px; }

/* ---- Technik */
.rah-tk-legend { display: flex; flex-wrap: wrap; gap: 8px 16px; margin: 0; padding: 0; border: 0; }
.rah-tk-legend legend { padding: 0; margin-bottom: 8px; font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--gold); }
.rah-tk-sys { display: inline-flex; align-items: center; gap: 8px; min-height: var(--tap); cursor: pointer; }
.rah-tk-sys input { width: 20px; height: 20px; margin: 0; accent-color: var(--sys, var(--gold)); cursor: pointer; }
.rah-tk-sw { display: inline-block; width: 12px; height: 12px; border-radius: 2px; background: var(--sys, var(--gold)); }
.rah-tk-tour { display: flex; align-items: center; gap: 8px; margin: 16px 0 8px; }
.rah-tk-tour output { flex: 1 1 auto; text-align: center; font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }
.rah-tk-detail { margin: 0 0 8px; padding: 8px 12px; min-height: 48px; border-left: 3px solid var(--sys, var(--line)); background: var(--bg-2); border-radius: 0 8px 8px 0; }
.rah-tk-detail b { display: block; font-weight: 400; color: #f3e3bd; }
.rah-tk-detail small { display: block; font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--sys, var(--gold)); }
.rah-tk-detail p { margin: 4px 0 0; font-size: 14px; color: var(--muted); white-space: pre-line; }
.rah-tk-list ul { list-style: none; margin: 0 0 8px; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.rah-tk-list .rah-group-h { color: var(--sys, var(--muted)); margin-top: 16px; }
.rah-tk-st { width: 100%; min-height: var(--tap); text-align: left; padding: 8px 12px; background: var(--bg-2); border: 1px solid rgba(217, 164, 65, 0.18); border-left: 3px solid var(--sys, var(--gold)); border-radius: 6px; color: var(--ink); }
.rah-tk-st:hover { border-color: var(--line-hi); border-left-color: var(--sys, var(--gold)); }
.rah-tk-st[aria-current="true"] { background: rgba(217, 164, 65, 0.22); }
.rah-tk-st.rah-off { opacity: 0.5; }
.rah-tk-facts h4 { margin: 8px 0 4px; font-size: 12px; font-weight: 400; letter-spacing: 0.1em; text-transform: uppercase; color: var(--gold); }
.rah-tk-facts ul { margin: 0; padding-left: 16px; font-size: 14px; color: var(--muted); }
.rah-tk-facts a { color: var(--gold-hi); word-break: break-all; }
/* 3D station markers: dots; the current / hovered one shows its name (phones: dots only) */
.rah-tk-labels { position: absolute; inset: 0; z-index: 1; overflow: hidden; pointer-events: none; }
.rah-tk-label { position: absolute; left: 0; top: 0; pointer-events: auto; display: inline-flex; align-items: center; gap: 8px; max-width: 220px; padding: 0; background: none; border: 0; font-size: 12px; line-height: 16px; color: var(--ink); will-change: transform; }
.rah-tk-label::before { content: ''; flex: none; width: 12px; height: 12px; border-radius: 50%; background: var(--sys, var(--gold)); box-shadow: 0 0 0 2px rgba(14, 9, 7, 0.85), 0 0 8px var(--sys, var(--gold)); }
.rah-tk-label::after { content: ''; position: absolute; left: -12px; top: -14px; width: 36px; height: 40px; }
.rah-tk-lt { display: none; padding: 2px 8px; border-radius: 999px; background: rgba(14, 9, 7, 0.9); border: 1px solid var(--sys, var(--gold)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rah-tk-label.rah-cur::before { width: 16px; height: 16px; }
.rah-tk-label.rah-cur .rah-tk-lt { display: block; }
@media (hover: hover) { .rah-tk-label:hover .rah-tk-lt { display: block; } }

/* ---- phones (<= 640 px): bottom tab bar, bottom sheets; the Spielleiste sits right above the tab bar */
@media (max-width: 640px) {
  #ui > .rah-root { --bar-h: calc(64px + var(--safe-b)); --kw: max(34px, calc((100vw - 16px) / 14)); }
  .rah-appbar { top: auto; bottom: 0; padding: 0 var(--safe-r) var(--safe-b) var(--safe-l); border-width: 1px 0 0; }
  .rah-brand { display: none; }
  .rah-nav { flex: 1 1 auto; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)) 56px; gap: 0; height: 64px; }
  .rah-act { flex-direction: column; justify-content: center; gap: 2px; height: 64px; min-height: 0; padding: 4px 2px; border-radius: 0; font-size: 12px; line-height: 16px; }
  .rah-act[aria-expanded="true"], .rah-act[aria-pressed="true"] { background: rgba(217, 164, 65, 0.18); color: var(--gold-hi); box-shadow: inset 0 3px 0 var(--gold); }
  .rah-act.rah-q { width: 40px; height: 40px; min-width: 0; margin: auto; padding: 0; border-radius: 50%; box-shadow: none; }
  .rah-act[aria-expanded="true"].rah-on::after { background: var(--gold-hi); }
  .rah-act.rah-on::after { right: calc(50% - 18px); }
  .rah-toast { top: calc(var(--safe-t) + 8px); }
  .rah-root[data-sheet] .rah-toast { left: 50%; }
  .rah-dock { left: 0; right: 0; bottom: var(--bar-h); max-width: none; gap: 0; }
  .rah-dock > * { border-radius: 0; border-width: 1px 0 0; }
  .rah-sl { padding: 6px max(8px, var(--safe-r)) 6px max(8px, var(--safe-l)); }
  .rah-sl-pill { left: auto; right: max(8px, var(--safe-r)); transform: none; bottom: calc(var(--bar-h) + 8px); }
  .rah-root[data-sheet] .rah-sl-pill { left: auto; }
  .rah-more { max-height: min(45vh, 360px); max-height: min(45dvh, 360px); padding: 12px; }
  .rah-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .rah-quick { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .rah-legend { display: none; }
}
@media (max-width: 640px) and (orientation: portrait) {
  .rah-sheet { left: 0; right: 0; top: auto; bottom: calc(var(--bar-h) + var(--dock-h)); width: auto; max-height: min(70vh, calc(100vh - var(--bar-h) - var(--dock-h) - 32px)); max-height: min(70dvh, calc(100dvh - var(--bar-h) - var(--dock-h) - 32px)); border-radius: 16px 16px 0 0; border-width: 1px 0 0; }
  .rah-sheet-head { position: relative; padding-top: 16px; }
  .rah-handle { display: block; position: absolute; left: 50%; top: 6px; width: 40px; height: 4px; margin-left: -20px; border-radius: 2px; background: rgba(240, 230, 210, 0.35); }
  .rah-root[data-sheet] .rah-dock { right: 0; }
  /* an open sheet: the Spielleiste collapses to its primary row (no panel, no keyboard) */
  .rah-root[data-sheet] .rah-dock > .rah-more, .rah-root[data-sheet] .rah-dock > .rah-osk, .rah-root[data-sheet] .rah-dock > .rah-legend { display: none; }
}
@media (max-width: 640px) and (orientation: landscape) {
  .rah-sheet { top: max(8px, var(--safe-t)); bottom: calc(var(--bar-h) + 8px); width: min(340px, 60vw); }
  .rah-root[data-sheet] .rah-dock { right: calc(min(340px, 60vw) + 16px); }
  #ui > .rah-root { --sheet-w: min(340px, 60vw); }
}
@media (max-height: 500px) {
  /* landscape phones: the Spielleiste is ONE row (seek bar inline, short manual names), low keys */
  .rah-sl { padding: 4px 8px; }
  .rah-sl-grid { grid-template-columns: auto minmax(0, 1fr) auto minmax(0, 2fr) auto auto auto auto auto; grid-template-areas: "pp ti st sk man kb con more min"; column-gap: 6px; }
  .rah-sl:not(.rah-loaded) .rah-sl-grid { grid-template-columns: auto minmax(0, 1fr) auto 0 auto auto auto auto auto; }
  .rah-sl.rah-loaded .rah-sl-grid { grid-template-columns: auto 0 auto minmax(0, 1fr) auto auto auto auto auto; }
  .rah-sl.rah-loaded .rah-sl-title { display: none; }
  .rah-sl-man, .rah-sl-kb, .rah-sl-con { margin-top: 0; }
  .rah-sl .rah-lbl { display: none; }
  .rah-sl .rah-sl-kb, .rah-sl .rah-sl-con, .rah-sl .rah-sl-more { min-width: var(--tap); padding: 8px; }
  .rah-sl .rah-seg button { flex: none; padding: 4px 10px; }
  .rah-sl .rah-seg .rah-full { display: none; }
  .rah-sl .rah-seg .rah-short { display: inline; }
  .rah-sl-seekrow { gap: 8px; padding: 0; }
  .rah-sl .rah-seek, .rah-root[data-osk] .rah-sl .rah-seek { height: 32px; }
  .rah-sl .rah-seek-track, .rah-root[data-osk] .rah-sl .rah-seek-track { top: 13px; }
  .rah-sl .rah-seek-thumb, .rah-root[data-osk] .rah-sl .rah-seek-thumb { top: 8px; }
  .rah-sl .rah-seek-tick, .rah-root[data-osk] .rah-sl .rah-seek-tick { top: 9px; }
  .rah-sl .rah-seek-lbl { display: none; }
  .rah-sl .rah-seek-tip { bottom: 30px; }
  .rah-more { max-height: calc(100vh - 160px); max-height: calc(100dvh - 160px); }
  .rah-osk-keys { height: 76px; }
  .rah-osk.rah-pedal .rah-osk-keys { height: 64px; }
  .rah-osk-map { height: 12px; margin-bottom: 4px; }
  .rah-osk { padding: 4px 8px; }
  .rah-dock { bottom: calc(8px + var(--safe-b)); gap: 4px; }
  .rah-legend { display: none; }
}
@media (max-width: 640px) and (max-height: 500px) { .rah-dock { bottom: var(--bar-h); } }
/* touch-only devices: no keyboard hints */
@media (hover: none) and (pointer: coarse) {
  .rah-kbd-only, .rah-root kbd.rah-hint-kbd { display: none !important; }
  .rah-root { --tap: 44px; }
}
@media (prefers-reduced-motion: reduce) {
  .rah-root *, .rah-root *::before, .rah-root *::after { transition: none !important; animation: none !important; }
}
`;

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'html') node.innerHTML = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of [].concat(children)) if (c !== null && c !== undefined && c !== false) node.append(c);
  return node;
}

const clearNode = (node) => { if (typeof node.replaceChildren === 'function') node.replaceChildren(); else node.textContent = ''; };
const ICONS = {
  play: '<path d="M7 5l12 7-12 7z" class="rah-f"/>',
  keys: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 5v9M12 5v14M16 5v9M8 14v5M16 14v5"/>',
  console: '<path d="M3 13h18l-2-6H5z"/><path d="M5 13v7M19 13v7M8 10h8"/>',
  more: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  chev: '<path d="M6 9l6 6 6-6"/>',
  stops: '<circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="7" r="2.5"/><circle cx="7" cy="17" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
  view: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  tech: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6"/><circle cx="12" cy="17.2" r=".6" class="rah-f"/>',
  pause: '<rect x="6.5" y="5" width="3.5" height="14" rx="1" class="rah-f"/><rect x="14" y="5" width="3.5" height="14" rx="1" class="rah-f"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.5" class="rah-f"/>',
};
const icon = (name) => {
  const s = document.createElementNS ? document.createElementNS('http://www.w3.org/2000/svg', 'svg') : document.createElement('svg');
  s.setAttribute('class', 'rah-ico');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[name].replace(/class="rah-f"/g, 'fill="currentColor" stroke="none"');
  return s;
};
const K = (s) => s.split(' ').map((k) => `<kbd>${k}</kbd>`).join('');

/** Help: task-oriented first, details as collapsible sections. `.rah-kbd-only` is hidden on touch-only devices. */
const HELP_HTML_TASKS = `
<h3>Spielen und Hören</h3>
<p>Tasten, Pedale, Registerzüge und Kolben im 3D-Bild anklicken oder antippen – jederzeit und in jeder Ansicht, mit mehreren Fingern auch Akkorde. Was auf einer Taste beginnt, spielt; ein Finger auf freier Fläche dreht die Kamera, zwei Finger zoomen und verschieben.</p>
<p>Die <b>Spielleiste</b> unten: <b>▶</b> spielt Bachs Toccata und Fuge d-Moll BWV 565, <b>⏸</b> hält an, <b>■</b> beendet. Im Fortschrittsbalken springst du an jede Stelle; die Marken zeigen Toccata, Fuge und Schluss. Du kannst jederzeit mitspielen – das Stück läuft weiter. Daneben wählst du das Manual (Choir, Great, Swell, Solo, Pedal), blendest die <b>Tastatur</b> ein (Ziehen über die Tasten = Glissando) und fliegst <b>Zum Spieltisch</b>; noch einmal drücken führt zur vorigen Ansicht zurück.</p>
<p><b>Mehr</b> öffnet Oktave, fertige Klänge, Schweller, MIDI-Keyboard, eigene MIDI-Datei, Lautstärke, Hall und die Interpretation (Spielweise, Tempo, Freiheit, Artikulation). Mit dem Pfeil rechts lässt sich die Spielleiste klein machen.</p>
<p class="rah-kbd-only">Mit der Computertastatur: weiße Tasten ${K('A S D F G H J K L Ö Ä')}, schwarze ${K('W E T Z U O P')}, Oktave ${K('Y')} / ${K('X')}, Manual ${K('F1')}–${K('F5')}, ${K('Leertaste')} Pause / weiter.</p>
<h3>So ziehst du Register</h3>
<p>Unter <b>Mehr</b> in der Spielleiste oder unter <b>Register</b> wählst du fertige Klänge: <b>Leise</b>, <b>Mittel</b>, <b>Voll</b>, <b>Tutti</b> (noch einmal tippen = zurück) und <b>Alles ab</b>. Einzelne Register findest du unter <b>Register</b> nach Werken sortiert oder über die Suche (Name, Fußtonlage oder Nummer 1–147). Zungenregister sind rot beschriftet. Koppeln, Kolben, Setzer, Schwelltritte und das MIDI-Gerät stehen unter „Erweitert“.</p>
<h3>Technik ansehen</h3>
<p><b>Technik</b> macht Gehäuse und Pfeifen durchscheinend und zeigt Wind (blau), Elektrik (gelb) und Mechanik (rot). Tippe auf eine Station oder gehe sie mit „Weiter ›“ der Reihe nach durch. Unter <b>Ansicht</b> findest du feste Blickwinkel und „Gehäuse ausblenden“.</p>
`;
const HELP_HTML_SHORTCUTS = `
<details class="rah-fold rah-kbd-only"><summary>Alle Tastenkürzel</summary>
<dl>
  <dt>Töne</dt><dd>weiße Tasten ${K('A S D F G H J K L Ö Ä')}, Halbtöne ${K('W E T Z U O P')} (ab c′, Pedal ab c); ${K('Y')} / ${K('X')} Oktave tiefer / höher.</dd>
  <dt>Manual</dt><dd>${K('F1')} Choir · ${K('F2')} Great · ${K('F3')} Swell · ${K('F4')} Solo · ${K('F5')} Pedal – gilt für Computertastatur, Bildschirm-Tastatur und MIDI-Kanal 1.</dd>
  <dt>Generalkolben</dt><dd>${K('1')} … ${K('9')} ${K('0')} = General 1–10 (auch Ziffernblock).</dd>
  <dt>Divisionalkolben</dt><dd>${K('⇧')} + ${K('1')} … ${K('0')} für das gewählte Manual (Choir: 1–5 Choir, 6–0 Orchestral; Solo: 1–5 Solo, 6–0 feste Bombard-Kolben; Pedal: Fußtritte 1–10).</dd>
  <dt>Auslöser</dt><dd>${K('Entf')} = Generalauslöser. ${K('Esc')} schließt zuerst die offene Tafel bzw. „Mehr“, beendet sonst eine Wiedergabe, sonst Generalauslöser.</dd>
  <dt>Sequenzer</dt><dd>${K('+')} vor, ${K('-')} zurück durch die Generalkombinationen.</dd>
  <dt>Setzer</dt><dd>${K('*')} oder ${K('Einfg')}; danach einen Kolben drücken speichert die Registrierung (bleibt im Browser).</dd>
  <dt>Schweller</dt><dd>${K('Bild↑')} / ${K('Bild↓')} öffnet / schließt den Schwellkasten des gewählten Manuals um 10 % (mit ${K('⇧')} ganz).</dd>
  <dt>Wiedergabe</dt><dd>${K('Leertaste')} Pause / weiter. Im Fortschrittsbalken (mit ${K('Tab')} erreichbar): ${K('←')} ${K('→')} ±5 s, ${K('Bild↑')} ${K('Bild↓')} ±30 s, ${K('Pos1')} / ${K('Ende')} Anfang / Ende.</dd>
  <dt>Suche</dt><dd>${K('/')} oder ${K('Strg')}+${K('K')} öffnet „Register suchen…“; ${K('Enter')} schaltet den ersten Treffer, ${K('↓')} ${K('↑')} wählen, Nummer + ${K('Enter')} schaltet dieses Register.</dd>
  <dt>Tafeln</dt><dd>${K('?')} Hilfe. ${K(TECHNIK_KEY)} Technik-Modus, ${K(PERF_KEY)} Leistungsanzeige. In der Technik-Tafel ${K(',')} / ${K('.')} vorige / nächste Station.</dd>
  <dt>Registertafel</dt><dd>${K('Tab')} springt zwischen den Gruppen, Pfeiltasten bewegen sich innerhalb, ${K('Leertaste')} / ${K('Enter')} schalten.</dd>
</dl>
</details>`;
const HELP_HTML_DETAILS = `
<details class="rah-fold"><summary>Demo und MIDI-Dateien</summary>
<ul>${DEMO_PIECES.map((p) => `<li><b>${p.title}</b> – ${p.subtitle}${p.source ? ` <small>(Quelle: ${p.source.credit}, ${p.source.licence})</small>` : ''}</li>`).join('')}</ul>
<p>Vollständige Toccata und Fuge (143 Takte, rund 10½ Minuten, in der bisherigen Spielweise 9), maschinell aus dem gemeinfreien Mutopia-Notensatz übernommen. Deine eigene Registrierung (auch die Schwelltritte) wird danach wiederhergestellt. Die Interpretationsregler wirken sofort an derselben Stelle und bleiben gespeichert.</p>
${DEMO_PIECES.filter((p) => p.performanceSource).map((p) => `<p><b>Spielweise „Gemessen“</b> (Voreinstellung; „Bisherige“ wählt die frühere Interpretation): ${p.performanceSource.credit} <small>(<a href="${p.performanceSource.url}" target="_blank" rel="noopener">Aufnahme</a>, <a href="${p.performanceSource.licenceUrl}" target="_blank" rel="noopener">${p.performanceSource.licence}</a>)</small></p>`).join('')}
<p>Eine eigene MIDI-Datei (.mid/.midi, Format 0 und 1, bis 4 MB, höchstens ${MIDI_MAX_SECONDS / 60} Minuten, höchstens ${MIDI_MAX_POLYPHONY} gleichzeitige Töne) lädst du in der Spielleiste unter <b>Mehr</b><span class="rah-kbd-only"> oder ziehst sie auf die Seite</span>; danach wählst du dort zwischen ihr und der Toccata. Sie wird nur im Browser gelesen und spielt mit der <b>aktuellen</b> Registrierung. Kanäle bzw. Spuren: 1. → Great, 2. → Swell, 3. → Choir, 4. → Solo; eine tiefe Bassstimme geht ins Pedal. Kanal 10 wird ignoriert.</p>
<p>MIDI-Keyboard: Kanal 1 spielt das gewählte Manual, Kanal 2–5 Choir, Great, Swell, Solo, Kanal 6 das Pedal.</p>
</details>
<details class="rah-fold"><summary>Technik-Modus</summary>
<p>Gehäuse, Pfeifen und Spieltisch werden durchscheinend, der Saal bis auf den Boden ausgeblendet. Die Kontrollkästchen blenden einzelne Systeme aus; die Punkte im Bild markieren die Stationen (antippen fliegt hin, die gewählte zeigt ihren Namen). „Quellen &amp; Annahmen“ trennt Belegtes von Angenommenem. Unter <b>Ansicht</b> gibt es im Technik-Modus zusätzliche Blickwinkel. Spielen bleibt möglich; die Anlagen reagieren darauf. Ausschalten stellt alles wieder her.</p>
</details>`;

const SOURCE_LABELS = [
  [/mander-organs\.com\/wp-content/, 'Mander-Spezifikation 2004 (PDF)'],
  [/mander-organs\.com/, 'Mander Organs, Projektseite'],
  [/wikipedia\.org/, 'Wikipedia'],
  [/npor\.org\.uk/, 'National Pipe Organ Register'],
  [/pipeorgandatabase\.org/, 'OHS Pipe Organ Database'],
  [/royalalberthall\.com/, 'Royal Albert Hall, Geschichte'],
];
const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const sourceLink = (url) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc((SOURCE_LABELS.find(([re]) => re.test(url)) || [null, new URL(url).hostname])[1])}</a>`;
const de = (n) => n.toLocaleString('de-DE');

/** "Über dieses Modell": what is sourced and what is assumed (numbers from stoplist META). */
export function aboutHtml() {
  const c = META.counts;
  const alt = META.totalPipesAlt;
  const clarion = stopById('pedal-clarion');
  const celestes = STOPS.filter((s) => s.rankStart && s.rankStart.some((n) => n > 0));
  const [primary, ...more] = META.sources;
  const clarionDd = clarion && clarion.pitchConflict
    ? `Pedal ${clarion.name}: Wikipedia/NPOR und OHS nennen ${clarion.pitchConflict[0]}′, die Mander-Spezifikation ${clarion.pitchConflict[1]}′; verwendet wird ${pitchLabel(clarion)}.`
    : '';
  return `
<details class="rah-fold rah-about"><summary>Über dieses Modell</summary>
<dl>
  <dt>Orgel</dt><dd>Willis 1871 · Harrison 1924/33 · Mander 2004.</dd>
  <dt>Quelle</dt><dd>Disposition nach der ${sourceLink(primary)}, abgeglichen mit ${more.map(sourceLink).join(', ')}.</dd>
  <dt>Register</dt><dd>${c.numberedStops} Registerzüge: ${c.speakingStops} klingende, ${c.derivedStops} abgeleitete (${c.extensions} Extensionen, ${c.transmissions} Transmissionen), ${c.percussionStops} Schlagwerke; dazu ${c.couplers} Koppeln und ${c.tremulants} Tremulanten (belegt).</dd>
  <dt>Pfeifen</dt><dd>${de(META.totalPipes)} Pfeifen laut Royal Albert Hall (Mander/OHS nennen ${de(alt.value)} klingende). Die Pfeifenzahl je Register ist nicht veröffentlicht, sondern errechnet (61 bzw. 32 Töne × Chöre, Extensionen nur die Zusatzoktave)${celestes.length ? `; dass die zweite Reihe von ${celestes.map((s) => s.name).join(' und ')} erst ab c beginnt, ist angenommen` : ''}.</dd>
  ${clarionDd ? `<dt>Quellenkonflikt</dt><dd>${clarionDd}</dd>` : ''}
  <dt>Klang</dt><dd>Synthetisch erzeugt (additive Wellenformen, künstlicher Hall) – keine Aufnahmen der echten Orgel; Lautstärken der Register sind geschätzt.</dd>
  <dt>Aufbau</dt><dd>Prospekt nach Fotografien nachgebildet; Innenaufbau, Windladen und Pfeifenaufstellung sind plausibel angenommen, nicht nach Bauplänen.</dd>
</dl>
</details>`;
}
export const helpHtml = () => HELP_HTML_TASKS + HELP_HTML_SHORTCUTS + HELP_HTML_DETAILS + aboutHtml();

// ---------------------------------------------------------------------------
// Main entry
// ---------------------------------------------------------------------------
export const START_STORAGE_KEY = 'rah-orgel-gestartet';
export const LEGEND_STORAGE_KEY = 'rah-orgel-tastenhilfe';
/** the three main actions of the app bar (+ the "?" for Hilfe); playing and listening live in the Spielleiste */
export const MAIN_ACTIONS = [
  { id: 'register', label: 'Register', icon: 'stops', title: 'Register, Koppeln und Kolben' },
  { id: 'ansicht', label: 'Ansicht', icon: 'view', title: 'Blickwinkel und Gehäuse' },
  { id: 'technik', label: 'Technik', icon: 'tech', title: `Technik-Modus: Wind, Elektrik, Mechanik (${TECHNIK_KEY})` },
];
const SHEETS = ['register', 'ansicht', 'technik', 'hilfe'];
const SHEET_TITLES = { register: 'Register', ansicht: 'Ansicht', technik: 'Technik', hilfe: 'Hilfe' };
export const KEYBOARD_STORAGE_KEY = 'rah-orgel-bildschirmtastatur';
export const BAR_MIN_STORAGE_KEY = 'rah-orgel-spielleiste-klein';
/** touch drags on empty space need this many px before they orbit while the camera is at the console */
export const CONSOLE_ORBIT_SLOP_PX = 24;
/** short title of a piece for the Spielleiste ("Toccata und Fuge d-Moll") */
export const shortTitle = (t) => String(t || '').replace(/\s+BWV\s*\d+.*$/, '');
const SEEK_STEP = 5, SEEK_PAGE = 30, SEEK_SNAP_PX = 8;

export function initInteraction(ctx) {
  const { THREE, camera, renderer, controls, bus } = ctx;
  const pickables = ctx.pickables || (ctx.pickables = []);
  const updaters = ctx.updaters || (ctx.updaters = []);
  const dom = renderer.domElement;
  const hasDOM = typeof document !== 'undefined' && typeof document.createElement === 'function';
  const mq = (q) => { try { return !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia(q).matches); } catch { return false; } };
  const vw = () => (typeof window !== 'undefined' && window.innerWidth) || 1200;
  const vh = () => (typeof window !== 'undefined' && window.innerHeight) || 800;
  const isPhone = () => vw() <= PHONE_PX;
  const isPortrait = () => vh() > vw();
  /** touch-only device (no hover, coarse pointer): no keyboard hints, on-screen keyboard on by default */
  const touchOnly = () => mq('(hover: none) and (pointer: coarse)');

  const audio = createOrganAudio();
  const book = createNoteBook(bus);
  const reg = { stops: new Set(), couplers: new Set(), tremulants: new Set() };
  const swell = new Map(SWELL_IDS.map((id) => [id, DEFAULT_SWELL]));
  const ui = { controls: new Map(), tabs: new Map(), sheets: new Map(), acts: new Map() };
  const perfNow = () => (globalThis.performance ? performance.now() : Date.now()) / 1000;
  let activeManual = MANUAL_GREAT;
  let storage = null;
  try { storage = globalThis.localStorage || null; } catch { storage = null; }
  const store = { get: (k) => { try { return storage ? storage.getItem(k) : null; } catch { return null; } }, set: (k, v) => { try { if (storage) storage.setItem(k, v); } catch { /* ignore */ } } };

  // ---- pipe tracker + batching ------------------------------------------
  const tracker = createPipeTracker(bus, () => reg);
  let batchDepth = 0;
  let pipesDirty = false;
  const touchPipes = () => { if (batchDepth) pipesDirty = true; else tracker.refresh(); };
  function batch(fn) {
    batchDepth++;
    try { return fn(); } finally {
      if (--batchDepth === 0 && pipesDirty) { pipesDirty = false; tracker.refresh(); }
    }
  }

  // ---- bus: one code path for every input ---------------------------------
  const safe = (fn) => (p) => { try { fn(p || {}); } catch (err) { console.warn('[Orgel]', err); } };
  bus.on('noteon', safe(({ midi, manual }) => { audio.noteOn(midi, manual); tracker.noteOn(midi, manual); oskMark(midi, manual, true); }));
  bus.on('noteoff', safe(({ midi, manual }) => { audio.noteOff(midi, manual); tracker.noteOff(midi, manual); oskMark(midi, manual, false); }));
  bus.on('stop', safe(({ id, on }) => { audio.setStop(id, on); syncControl('stop', id, on); touchPipes(); }));
  bus.on('coupler', safe(({ id, on }) => { audio.setCoupler(id, on); syncControl('coupler', id, on); touchPipes(); }));
  bus.on('tremulant', safe(({ id, on }) => { audio.setTremulant(id, on); syncControl('tremulant', id, on); }));
  bus.on('swell', safe(({ id, value }) => { audio.setSwell(id, value); syncControl('swell', id, value); syncPlaySwell(); }));
  bus.on('piston', safe(({ id, on }) => { flashControl('piston', id); if (on !== undefined) syncControl('piston', id, on); }));

  function setStop(id, on) {
    if (!STOP_SET.has(id)) return false;
    on = !!on;
    if (reg.stops.has(id) === on) return false;
    if (on) reg.stops.add(id); else reg.stops.delete(id);
    bus.emit('stop', { id, on });
    return true;
  }
  function setCoupler(id, on) {
    if (!COUPLER_BY_ID.has(id)) return false;
    on = !!on;
    if (reg.couplers.has(id) === on) return false;
    if (on) reg.couplers.add(id); else reg.couplers.delete(id);
    bus.emit('coupler', { id, on });
    return true;
  }
  function setTremulant(id, on) {
    if (!TREMULANT_IDS.includes(id)) return false;
    on = !!on;
    if (reg.tremulants.has(id) === on) return false;
    if (on) reg.tremulants.add(id); else reg.tremulants.delete(id);
    bus.emit('tremulant', { id, on });
    return true;
  }
  function setSwell(id, value) {
    if (!swell.has(id)) return false;
    const v = Math.round(Math.min(1, Math.max(0, +value || 0)) * 1000) / 1000;
    if (swell.get(id) === v) return false;
    swell.set(id, v);
    bus.emit('swell', { id, value: v });
    return true;
  }
  const toggleStop = (id) => setStop(id, !reg.stops.has(id));
  const toggleCoupler = (id) => setCoupler(id, !reg.couplers.has(id));
  const toggleTremulant = (id) => setTremulant(id, !reg.tremulants.has(id));

  function snapshot() { return { stops: [...reg.stops], couplers: [...reg.couplers], tremulants: [...reg.tremulants] }; }
  function applyScoped(scope, s) {
    batch(() => {
      const st = new Set(s.stops || []), cp = new Set(s.couplers || []), tr = new Set(s.tremulants || []);
      for (const id of scope.stops) setStop(id, st.has(id));
      for (const id of scope.couplers) setCoupler(id, cp.has(id));
      for (const id of scope.tremulants) setTremulant(id, tr.has(id));
    });
  }
  const applySnapshot = (s) => applyScoped(ALL_SCOPE, s);

  // ---- combination system -------------------------------------------------
  const combos = createCombinationSystem({
    getState: () => reg,
    apply: applyScoped,
    setStop, setCoupler,
    storage,
    onChange: (info) => {
      if (info.message) status(info.message);
      if (info.kind === 'setter') { ui.sheets.get('register')?.classList.toggle('rah-armed', info.armed); syncControl('piston', 'setter', info.armed); }
      if (info.kind === 'level') updateLevel();
    },
  });

  function pressPiston(id) {
    if (!ACC_BY_ID.has(id) || !PISTON_IDS.includes(id)) return false;
    // the press itself first, then the registration changes it causes
    const payload = { id };
    if (id === 'setter') payload.on = !combos.isArmed();
    else if (TOGGLE_ACCESSORIES.has(id)) payload.on = !combos.isToggleOn(id);
    bus.emit('piston', payload);
    let res;
    batch(() => { res = combos.press(id); });
    if (res && res.action === 'recall') status(`${accessoryLabel(id)}`);
    if (res && res.action === 'cancel') status(accessoryLabel(id));
    tuttiSaved = null; countersDirty = true;
    return !!(res && res.ok);
  }

  // Tutti: reversible full organ
  let tuttiSaved = null;
  function tutti() {
    if (tuttiSaved) { const s = tuttiSaved; tuttiSaved = null; applySnapshot(s); status('Tutti aus'); }
    else { const s = snapshot(); applySnapshot(TUTTI_REGISTRATION); tuttiSaved = s; status('Tutti'); }
    countersDirty = true;
  }
  function allOff() { pressPiston('general-cancel'); }
  /** quick registrations (Leise / Mittel / Voll: factory general pistons; Tutti; Alles ab) */
  function quickRegistration(id) {
    const q = QUICK_REGISTRATIONS.find((x) => x.id === id);
    if (!q) return false;
    audio.unlock();
    if (id === 'tutti') { tutti(); return true; }
    if (id === 'aus') { allOff(); return true; }
    tuttiSaved = null;
    applySnapshot(DEFAULT_COMBINATIONS[q.piston]);
    countersDirty = true;
    status(`${q.label} (${accessoryLabel(q.piston)})`);
    return true;
  }
  const sameSet = (set, arr) => set.size === arr.length && arr.every((x) => set.has(x));
  function quickMatches(id) {
    if (id === 'tutti') return !!tuttiSaved;
    const q = QUICK_REGISTRATIONS.find((x) => x.id === id);
    if (!q || !q.piston) return false;
    const s = DEFAULT_COMBINATIONS[q.piston];
    return sameSet(reg.stops, s.stops) && sameSet(reg.couplers, s.couplers) && sameSet(reg.tremulants, s.tremulants || []);
  }

  // ---- demo / player ------------------------------------------------------------
  // demo registration includes the swell pedals (built-in pieces may set and change them)
  const setAnyControl = (id, on) => (STOP_SET.has(id) ? setStop(id, on) : COUPLER_BY_ID.has(id) ? setCoupler(id, on) : TREMULANT_IDS.includes(id) ? setTremulant(id, on) : false);
  const applySwells = (sw) => { for (const [id, v] of Object.entries(sw || {})) setSwell(id, v); };
  const demo = createDemoPlayer({
    book,
    capture: () => ({ ...snapshot(), swell: Object.fromEntries(swell) }),
    restore: (s) => { applySnapshot(s); applySwells(s.swell); },
    applyRegistration: (s) => { applySnapshot(s); applySwells(s.swell); },
    applyChange: (c) => batch(() => { for (const id of c.off || []) setAnyControl(id, false); for (const id of c.on || []) setAnyControl(id, true); applySwells(c.swell); }),
    pressPiston,
    onState: (playing, piece, update) => {
      if (playing && !update && scrub) scrub = null;
      if (!playing) { scrub = null; clearTimeout(scrubTimer); }
      syncPlayer(playing, piece, update);
    },
  });
  updaters.push(() => { demo.update(perfNow()); updatePlayer(); });

  function playPiece(p) {
    audio.unlock();
    dismissStart();
    releaseUserNotes();
    if (p.notices && p.notices.length) status(p.notices.join(' '));
    demo.start(p);
  }
  // performance options of the built-in pieces (sliders in the player strip), persisted
  let perfOpts = loadPerformanceOptions(storage);
  const builtInPiece = (def, compiled) => ({ id: def.id, title: def.title, score: compiled.score, registration: def.registration, keepOnUserInput: true, builtIn: def, compiled });
  /** play a built-in piece (from score time `at`, seconds) */
  function playBuiltIn(id, at = 0) {
    const def = DEMO_PIECES.find((x) => x.id === id) || DEMO_PIECES[0];
    const compiled = def.compile(perfOpts);
    audio.unlock();
    dismissStart();
    releaseUserNotes();
    selectedPiece = 'builtin';
    demo.start(builtInPiece(def, compiled), { at: Math.max(0, +at || 0) });
  }
  // piece of the ▶ button: the built-in Toccata, or the last loaded MIDI file
  let selectedPiece = 'builtin';
  let midiLoaded = null;
  /** ▶ when nothing is loaded: start the selected piece */
  function playSelected() {
    if (selectedPiece === 'midi' && midiLoaded) playPiece(midiLoaded);
    else playBuiltIn(DEMO_PIECES[0].id);
  }
  /** the ▶ / ⏸ button: start, pause or resume */
  function togglePlay() {
    audio.unlock();
    dismissStart();
    if (demo.isPlaying()) return togglePause();
    playSelected();
    return true;
  }
  /** choose the piece of the ▶ button; while something plays, the chosen piece starts */
  function selectPiece(which) {
    if (which === 'midi' && !midiLoaded) return false;
    selectedPiece = which === 'midi' ? 'midi' : 'builtin';
    if (demo.isPlaying()) playSelected(); else syncPlayer(false, null);
    return true;
  }
  /** new options: re-compile the running built-in piece and continue at the same musical position */
  function setPerformanceOptions(next, { persist = true } = {}) {
    perfOpts = normalizeOptions({ ...perfOpts, ...next });
    if (persist) savePerformanceOptions(storage, perfOpts);
    syncPerformanceControls();
    const p = demo.isPlaying() ? demo.piece() : null;
    if (!p || !p.builtIn) return;
    const pos = p.compiled.positionAt(demo.time());
    const compiled = p.builtIn.compile(perfOpts);
    demo.reload(builtInPiece(p.builtIn, compiled), compiled.timeAtPos(pos.p));
  }
  let recompileTimer = null;
  function schedulePerformanceOptions(next, delay = 220) {
    clearTimeout(recompileTimer);
    recompileTimer = setTimeout(() => setPerformanceOptions(next), delay);
  }
  function syncPerformanceControls() {
    for (const c of PERFORMANCE_CONTROLS) if (ui.perf && ui.perf[c.id]) showPerformanceValue(c.id, Math.round(perfOpts[c.id] * 100));
    const cur = perfOpts.interpretation;
    for (const b of (ui.perf && ui.perf.interpBtns) || []) b.setAttribute('aria-pressed', b.getAttribute('data-interp') === cur ? 'true' : 'false');
  }
  function showPerformanceValue(id, v) {
    const input = ui.perf && ui.perf[id];
    if (!input) return;
    if (+input.value !== v) input.value = String(v);
    ui.perf[`${id}Out`].textContent = `${v} %`;
    const c = PERFORMANCE_CONTROLS.find((x) => x.id === id);
    input.setAttribute('aria-valuetext', c && c.lo ? `${v} Prozent (0 = ${c.lo}, 200 = ${c.hi})` : `${v} Prozent`);
  }
  /** bytes -> play; returns { ok, error? }. Never throws. */
  function playMidiBytes(name, bytes) {
    const parsed = parseMidiFile(bytes);
    const mapped = midiToScore(parsed);
    if (!mapped.ok) { showError(mapped.error); return mapped; }
    const title = String(name || 'MIDI-Datei').replace(/\.(mid|midi|smf|kar)$/i, '') || 'MIDI-Datei';
    midiLoaded = midiPiece(title, mapped);
    selectedPiece = 'midi';
    playPiece(midiLoaded);
    return mapped;
  }
  async function playMidiFile(file) {
    if (!file) return;
    if (!/\.(mid|midi|smf|kar)$/i.test(file.name || '') && !/midi/.test(file.type || '')) { showError('Bitte eine MIDI-Datei (.mid oder .midi) wählen.'); return; }
    if (file.size > MIDI_MAX_BYTES) { showError('Die Datei ist zu groß (höchstens 4 MB).'); return; }
    let buf;
    try {
      buf = file.arrayBuffer ? await file.arrayBuffer() : await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsArrayBuffer(file); });
    } catch { showError('Die Datei konnte nicht gelesen werden.'); return; }
    playMidiBytes(file.name, buf);
  }
  function showError(msg) { status(`MIDI-Datei nicht abspielbar: ${msg}`, { error: true, ms: 7000 }); }

  // ---- player strip: play / pause, stop, title, seekable bar, interpretation -----
  let scrub = null;        // { wasPaused, t } while the bar is dragged / keyed
  let scrubTimer = null;
  let shownSecond = -1;
  let posText = '';
  const sectionsOf = (p) => (p && p.builtIn && p.compiled ? p.compiled.sections || [] : []);
  /** "Fuge · Takt 54 · Fuga" for the built-in piece at score time t */
  function positionText(t) {
    const p = demo.piece();
    if (!p || !p.builtIn) return p && p.keepRegistration ? 'MIDI-Datei · spielt mit deiner Registrierung' : '';
    const pos = p.compiled.positionAt(t);
    const sec = sectionAt(p.compiled.sections, pos.bar, pos.at);
    let mark = null;
    for (const m of p.compiled.marks || []) if (pos.bar > m.bar || (pos.bar === m.bar && pos.at >= (m.at || 0))) mark = m;
    return [sec ? sec.title : '', `Takt ${pos.bar}`, mark ? mark.label : ''].filter(Boolean).join(' · ');
  }
  const sectionNameAt = (t) => { let name = ''; for (const s of sectionsOf(demo.piece())) if (t >= s.time - 0.31) name = s.title; return name; };
  /** title + subtitle of the Spielleiste when nothing plays (the piece ▶ would start) */
  function idleTitle() {
    if (selectedPiece === 'midi' && midiLoaded) return { title: midiLoaded.title, sub: 'MIDI-Datei · spielt mit deiner Registrierung', full: midiLoaded.title };
    const d = DEMO_PIECES[0];
    const bwv = /BWV\s*\d+/.exec(d.title);
    return { title: shortTitle(d.title), sub: [d.composer, bwv ? bwv[0] : ''].filter(Boolean).join(' · '), full: d.title };
  }
  /** Spielleiste state: ▶ / ⏸ (+ indicator dot), ■ and the seek row only while a piece is loaded */
  function syncPlayer(playing, piece, update) {
    if (ui.sl) {
      ui.sl.classList.toggle('rah-loaded', playing);
      ui.slStop.hidden = !playing;
      ui.slSeekRow.hidden = !playing;
      const paused = playing && demo.isPaused();
      const running = playing && !paused;
      ui.slPP.replaceChildren?.(icon(running ? 'pause' : 'play'));
      ui.slPP.classList.toggle('rah-on', playing);
      const idle = idleTitle();
      const label = running ? 'Pause' : paused ? 'Weiter' : `${idle.full} abspielen`;
      ui.slPP.setAttribute('aria-label', label);
      ui.slPP.title = running ? 'Pause (Leertaste)' : paused ? 'Weiter (Leertaste)' : `${idle.full} abspielen`;
      if (ui.pill) ui.pill.classList.toggle('rah-on', playing);
      if (playing) {
        ui.slTitle.textContent = piece.builtIn ? shortTitle(piece.title) : piece.title;
        ui.slTitle.title = piece.title;
        if (!update) buildTicks(piece);
        syncPerformanceControls();
        shownSecond = -1; posText = '';
        updatePlayer(true);
      } else {
        ui.slTitle.textContent = idle.title;
        ui.slTitle.title = idle.full;
        ui.slSub.textContent = idle.sub;
        posText = '';
      }
    }
    syncPieces();
    syncLayout();
  }
  function syncPieces() {
    for (const b of ui.pieceBtns || []) {
      const which = b.getAttribute('data-piece');
      if (which === 'midi') { b.hidden = !midiLoaded; if (midiLoaded) { b.textContent = midiLoaded.title; b.title = `MIDI-Datei: ${midiLoaded.title}`; } }
      b.setAttribute('aria-pressed', (which === 'midi' ? selectedPiece === 'midi' && !!midiLoaded : selectedPiece !== 'midi' || !midiLoaded) ? 'true' : 'false');
    }
  }
  function buildTicks(piece) {
    if (!ui.seekTicks) return;
    clearNode(ui.seekTicks);
    const dur = demo.duration;
    if (!dur) return;
    for (const s of sectionsOf(piece)) {
      const f = Math.min(1, Math.max(0, s.time / dur));
      const pct = `${(f * 100).toFixed(2)}%`;
      ui.seekTicks.append(el('span', { class: 'rah-seek-tick', style: `left:${pct}`, 'data-time': String(s.time) }));
      ui.seekTicks.append(el('span', { class: `rah-seek-lbl${f < 0.06 ? ' rah-l' : f > 0.9 ? ' rah-r' : ''}`, style: `left:${pct}`, text: s.title }));
    }
  }
  function renderProgress(t) {
    if (!ui.seek) return;
    const dur = demo.duration || 0;
    const f = dur ? Math.min(1, Math.max(0, t / dur)) : 0;
    const pct = `${(f * 100).toFixed(2)}%`;
    ui.seekFill.style.width = pct;
    ui.seekThumb.style.left = pct;
    const sec = Math.floor(t);
    if (sec !== shownSecond) {
      shownSecond = sec;
      ui.slTime.textContent = `${formatTime(Math.min(t, dur))} / ${formatTime(dur)}`;
      ui.seek.setAttribute('aria-valuemax', String(Math.round(dur)));
      ui.seek.setAttribute('aria-valuenow', String(Math.round(Math.min(t, dur))));
      const sn = sectionNameAt(t);
      ui.seek.setAttribute('aria-valuetext', `${formatTime(Math.min(t, dur))} von ${formatTime(dur)}${sn ? ` · ${sn}` : ''}`);
    }
    const txt = positionText(t);
    if (txt !== posText) { posText = txt; ui.slSub.textContent = txt; }
  }
  function updatePlayer(force = false) {
    if (!ui.seek || bar.min || !demo.isPlaying()) return;
    if (scrub && !force) return;
    renderProgress(scrub ? scrub.t : demo.progress().elapsed);
  }
  /** scrub session: playback pauses (all notes released) while the position is chosen */
  function beginScrub() {
    if (!demo.isPlaying()) return null;
    if (!scrub) {
      const wasPaused = demo.isPaused();
      if (!wasPaused) demo.pause();
      scrub = { wasPaused, t: demo.time() };
    }
    return scrub;
  }
  function previewScrub(t) {
    if (!scrub) return;
    scrub.t = Math.max(0, Math.min(demo.duration || 0, t));
    renderProgress(scrub.t);
  }
  function endScrub(commit = true) {
    clearTimeout(scrubTimer);
    const s = scrub;
    scrub = null;
    if (!s || !demo.isPlaying()) return false;
    if (commit) demo.seekTo(s.t);
    if (!s.wasPaused) demo.resume();
    updatePlayer(true);
    return true;
  }
  /** jump to score time t (keeps a running / paused state) */
  function seekTo(t) { if (!beginScrub()) return false; previewScrub(t); return endScrub(true); }
  function togglePause() {
    if (!demo.isPlaying()) return false;
    audio.unlock();
    return demo.togglePause();
  }
  /** score time under a pointer x (snaps to a section tick within SEEK_SNAP_PX) */
  function timeAtX(x) {
    const r = ui.seek.getBoundingClientRect ? ui.seek.getBoundingClientRect() : { left: 0, width: 0 };
    const dur = demo.duration || 0;
    if (!r.width || !dur) return 0;
    const f = Math.min(1, Math.max(0, (x - r.left) / r.width));
    for (const s of sectionsOf(demo.piece())) {
      if (Math.abs((s.time / dur) * r.width - (x - r.left)) <= SEEK_SNAP_PX) return Math.max(0, s.time - 0.3);
    }
    return f * dur;
  }
  function showSeekTip(x, t) {
    if (!ui.seekTip) return;
    const r = ui.seek.getBoundingClientRect ? ui.seek.getBoundingClientRect() : { left: 0, width: 0 };
    const sn = sectionNameAt(t);
    ui.seekTip.textContent = `${formatTime(t)}${sn ? ` · ${sn}` : ''}`;
    ui.seekTip.style.left = `${Math.max(24, Math.min(r.width - 24, x - r.left))}px`;
    ui.seekTip.hidden = false;
  }

  /** every note played by the user (3D keys, computer keyboard, on-screen keyboard, MIDI):
   *  playing along is the normal case, a running piece is never stopped */
  function userPress(source, midi, manual) {
    dismissStart();
    book.press(source, midi, manual);
  }
  const userRelease = (source, midi, manual) => book.release(source, midi, manual);
  const releaseUserNotes = () => book.releaseAll((s) => s !== 'demo');

  // ---- camera presets -----------------------------------------------------
  // render-on-demand hooks provided by main.js (absent in tests / other hosts)
  const requestRender = (s = 0) => { try { if (typeof ctx.requestRender === 'function') ctx.requestRender(s); } catch { /* ignore */ } };
  const requestShadow = (s = 0) => { try { if (typeof ctx.requestShadowUpdate === 'function') ctx.requestShadowUpdate(s); } catch { /* ignore */ } };
  /** px covered at the top (desktop app bar) and bottom (phone tab bar, dock) of the canvas */
  function viewInsets() {
    const h = vh();
    let top = 0, bottom = 0;
    const rect = (n) => (n && !n.hidden && n.getBoundingClientRect ? n.getBoundingClientRect() : null);
    const a = rect(ui.appbar);
    if (a && a.height) { if (a.top < h / 2) top = Math.max(0, a.bottom); else bottom = Math.max(0, h - a.top); }
    const d = rect(ui.dock);
    if (d && d.height) bottom = Math.max(bottom, h - d.top);
    const maxCover = h * 0.6;
    if (top + bottom > maxCover) { const k = maxCover / (top + bottom); top *= k; bottom *= k; }
    return { top, bottom };
  }
  let camAnim = null;
  /** animated camera flight (same easing / duration as the presets) to a { pos, target, fit?, exact? } view */
  function flyTo(view, { seat: keepSeat = false } = {}) {
    if (!view || !THREE) return false;
    if (!keepSeat && seat) { seat = null; syncSeat(); } // another view: "Zum Spieltisch" is no longer active
    let pos = view.pos, target = view.target;
    if (!view.exact) {
      const ins = viewInsets();
      ({ pos, target } = framedView(view, { fov: camera.fov, width: vw(), height: vh(), top: ins.top, bottom: ins.bottom, maxDistance: Math.min(controls.maxDistance || 70, FIT_MAX_DISTANCE) }));
    }
    camAnim = { t: 0, fromPos: camera.position.clone(), fromTarget: controls.target.clone(), toPos: new THREE.Vector3(...pos), toTarget: new THREE.Vector3(...target) };
    requestRender(0.2);
    return true;
  }
  function goToPreset(id) {
    const p = CAMERA_PRESETS.find((x) => x.id === id) || (tk.on ? tk.presets.find((x) => x.id === id) : null);
    if (!p) return false;
    return flyTo(p);
  }
  updaters.push((time, dt) => {
    if (!camAnim) return;
    camAnim.t = Math.min(1, camAnim.t + (dt || 0.016) / CAMERA_MOVE_SECONDS);
    const k = easeInOut(camAnim.t);
    camera.position.lerpVectors(camAnim.fromPos, camAnim.toPos, k);
    controls.target.lerpVectors(camAnim.fromTarget, camAnim.toTarget, k);
    if (camAnim.t >= 1) camAnim = null;
    requestRender(0.2); // let OrbitControls damping settle after the flight
  });

  // ---- "Zum Spieltisch": camera shortcut only --------------------------------------
  // Flies to the organist's view of the selected manual (pedal: pedalboard) and remembers the
  // previous view; pressing again flies back. Nothing else changes (stops, playback, input, touch
  // configuration). Choosing another view (preset, station) ends it; a manual change follows it.
  let seat = null; // camera before "Zum Spieltisch" ({ pos, target, exact }) while it is active
  /** organist's view of manual m (world coordinates from the console api, else the 'spieltisch' preset) */
  function playView(m) {
    const g = ctx.groups && ctx.groups.console;
    const api = g && g.userData && g.userData.api;
    const o = g && g.position ? g.position : { x: 0, y: 0, z: 2.3 };
    if (m === MANUAL_PEDAL) {
      const v = api && api.views && api.views.pedals;
      if (v && arr3(v.position) && arr3(v.target)) return { pos: arr3(v.position), target: arr3(v.target), fit: [1.3, 0.6] };
      return { pos: [o.x, o.y + 1.1, o.z + 1.2], target: [o.x, o.y + 0.25, o.z - 0.2], fit: [1.3, 0.6] };
    }
    if (api && Array.isArray(api.manualTopY) && Array.isArray(api.manualFrontZ)) {
      const y = o.y + api.manualTopY[m], z = o.z + api.manualFrontZ[m] - 0.08;
      const w = Number.isFinite(api.keyboardWidth) ? api.keyboardWidth : 0.86;
      return { pos: [o.x, y + 0.42, z + 0.62], target: [o.x, y, z], fit: [w * 1.06, 0.34] };
    }
    const p = CAMERA_PRESETS.find((x) => x.id === 'spieltisch');
    return { pos: p.pos, target: [p.target[0], p.target[1] + 0.05 * (m - 1), p.target[2]], fit: [0.95, 0.5] };
  }
  function setConsoleView(on) {
    on = !!on;
    if (on === !!seat) return false;
    if (on) {
      const saved = { pos: camera.position.toArray(), target: controls.target.toArray(), exact: true };
      flyTo(playView(activeManual), { seat: true });
      seat = saved;
    } else {
      const back = seat;
      seat = null;
      flyTo(back, { seat: true });
    }
    syncSeat();
    requestRender(0.5);
    return true;
  }
  const toggleConsoleView = () => setConsoleView(!seat);
  function syncSeat() {
    if (!ui.slCon) return;
    ui.slCon.setAttribute('aria-pressed', seat ? 'true' : 'false');
    ui.slCon.title = seat ? 'Zurück zur vorigen Ansicht' : `Zum Spieltisch: Blick auf ${MANUAL_LABELS[activeManual]}`;
    ui.slCon.setAttribute('aria-label', seat ? 'Zurück zur vorigen Ansicht' : 'Zum Spieltisch');
  }

  // ---- Spielleiste state: on-screen keyboard, "Mehr" panel, minimised ---------------
  const bar = { osk: store.get(KEYBOARD_STORAGE_KEY) === '1', min: store.get(BAR_MIN_STORAGE_KEY) === '1', more: false };
  function setKeyboardVisible(v) {
    bar.osk = !!v;
    store.set(KEYBOARD_STORAGE_KEY, bar.osk ? '1' : '0');
    if (bar.osk && bar.min) { bar.min = false; store.set(BAR_MIN_STORAGE_KEY, '0'); }
    syncBar();
  }
  /** minimised: only a pill remains (keyboard hidden too); playback and 3D playing continue */
  function setBarMinimised(v) {
    bar.min = !!v;
    store.set(BAR_MIN_STORAGE_KEY, bar.min ? '1' : '0');
    if (bar.min) bar.more = false;
    syncBar();
    if (!bar.min) updatePlayer(true);
    try { (bar.min ? ui.pill : ui.slMin)?.focus({ preventScroll: true }); } catch { /* ignore */ }
  }
  function setMoreOpen(v) {
    bar.more = !!v;
    if (bar.more) { if (bar.min) { bar.min = false; store.set(BAR_MIN_STORAGE_KEY, '0'); } if (isPhone() && currentSheet) closeSheet(false); }
    syncBar();
  }
  function syncBar() {
    if (!bar.osk || bar.min) releaseOsk();
    if (!ui.dock) return;
    ui.dock.hidden = bar.min;
    if (ui.pill) ui.pill.hidden = !bar.min;
    if (ui.more) ui.more.hidden = !bar.more;
    if (ui.slMore) ui.slMore.setAttribute('aria-expanded', bar.more ? 'true' : 'false');
    if (ui.slKb) ui.slKb.setAttribute('aria-pressed', bar.osk ? 'true' : 'false');
    const show = bar.osk && !bar.min;
    const build = show && ui.osk.hidden;
    ui.osk.hidden = !show;
    if (ui.root) { if (show) ui.root.setAttribute('data-osk', ''); else ui.root.removeAttribute('data-osk'); }
    syncLayout(); // the dock is visible again first, so the keyboard can measure and scroll
    if (build) buildOsk();
    requestRender(0.3);
  }
  function syncLayout() {
    if (!ui.root || !ui.dock || !ui.root.style || !ui.root.style.setProperty) return;
    const h = ui.dock.hidden ? 0 : ui.dock.offsetHeight || 0;
    ui.root.style.setProperty('--dock-h', `${h}px`);
  }

  // ---- on-screen keyboard ---------------------------------------------------------------
  const oskPtr = new Map(); // pointerId -> { src, midi, manual }
  function oskCompass(m) { return [MANUAL_MIN, m === MANUAL_PEDAL ? PEDAL_MAX : MANUAL_MAX]; }
  function buildOsk() {
    if (!ui.oskInner) return;
    const m = activeManual;
    const [lo, hi] = oskCompass(m);
    const lay = keyboardLayout(lo, hi);
    clearNode(ui.oskInner);
    ui.oskKeyEls = new Map();
    ui.oskManual = m;
    ui.osk.classList.toggle('rah-pedal', m === MANUAL_PEDAL);
    ui.oskInner.style.width = `calc(var(--kw) * ${lay.whiteCount})`;
    for (const w of lay.whites) {
      const k = el('div', { class: 'rah-osk-w', 'data-midi': String(w.midi), style: `left:calc(var(--kw) * ${w.i})` }, w.midi % 12 === 0 ? [noteName(w.midi)] : []);
      ui.oskInner.append(k); ui.oskKeyEls.set(w.midi, k);
    }
    for (const b of lay.blacks) {
      const k = el('div', { class: 'rah-osk-b', 'data-midi': String(b.midi), style: `left:calc(var(--kw) * ${b.x.toFixed(2)})` });
      ui.oskInner.append(k); ui.oskKeyEls.set(b.midi, k);
    }
    for (const [midi, k] of ui.oskKeyEls) if (book.isHeld(midi, m)) k.classList.add('rah-down');
    ui.osk.setAttribute('aria-label', `Bildschirm-Tastatur: ${MANUAL_LABELS[m]}`);
    scrollOskTo(baseFor(m));
  }
  function oskMark(midi, manual, on) {
    if (!ui.oskKeyEls || manual !== ui.oskManual) return;
    const k = ui.oskKeyEls.get(midi);
    if (k) k.classList.toggle('rah-down', on);
  }
  /** scroll so that `midi` sits one white key from the left edge */
  function scrollOskTo(midi) {
    const keys = ui.oskKeys;
    if (!keys) return;
    const [lo] = oskCompass(activeManual);
    const idx = keyboardLayout(lo, Math.max(lo, midi)).whiteCount - 1;
    const kw = keyWidthPx();
    keys.scrollLeft = Math.max(0, (idx - 1) * kw);
    syncOskMap();
  }
  function keyWidthPx() {
    const first = ui.oskKeyEls && ui.oskKeyEls.get(MANUAL_MIN);
    const w = first && first.offsetWidth;
    return w || 36;
  }
  function syncOskMap() {
    const keys = ui.oskKeys, win = ui.oskWin;
    if (!keys || !win) return;
    const total = keys.scrollWidth || 1, vis = keys.clientWidth || total;
    win.style.left = `${((keys.scrollLeft / total) * 100).toFixed(2)}%`;
    win.style.width = `${Math.min(100, (vis / total) * 100).toFixed(2)}%`;
  }
  function oskKeyAt(e) {
    let t = null;
    if (typeof document !== 'undefined' && typeof document.elementFromPoint === 'function' && Number.isFinite(e.clientX)) t = document.elementFromPoint(e.clientX, e.clientY);
    if (!t || !(ui.oskKeys.contains ? ui.oskKeys.contains(t) : true)) t = e.target;
    while (t && t !== ui.oskKeys && !(t.getAttribute && t.getAttribute('data-midi'))) t = t.parentNode;
    const v = t && t.getAttribute ? t.getAttribute('data-midi') : null;
    if (v === null || v === undefined) return null;
    const midi = +v;
    const [lo, hi] = oskCompass(activeManual);
    return midi >= lo && midi <= hi ? midi : null;
  }
  function oskDown(e) {
    const midi = oskKeyAt(e);
    if (midi === null) return;
    if (e.preventDefault) e.preventDefault();
    try { ui.oskKeys.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    audio.unlock();
    const st = { src: `osk${e.pointerId}`, midi, manual: activeManual };
    oskPtr.set(e.pointerId, st);
    userPress(st.src, midi, st.manual);
  }
  function oskMove(e) {
    const st = oskPtr.get(e.pointerId);
    if (!st) return;
    const midi = oskKeyAt(e);
    if (midi === st.midi) return;
    if (st.midi !== null) userRelease(st.src, st.midi, st.manual);
    st.midi = midi;
    if (midi !== null) userPress(st.src, midi, st.manual);
  }
  function oskUp(e) {
    const st = oskPtr.get(e.pointerId);
    if (!st) return;
    oskPtr.delete(e.pointerId);
    book.releaseSource(st.src);
  }
  function releaseOsk() { for (const st of oskPtr.values()) book.releaseSource(st.src); oskPtr.clear(); }

  // ---- Technik-Modus ----------------------------------------------------------
  const lateUpdaters = ctx.lateUpdaters || (ctx.lateUpdaters = []);
  const tk = {
    on: false, ghost: null, api: null, populated: false, stations: [], systems: [], presets: [], index: -1,
    hidden: new Set(), labels: [], labelsDirty: true, sig: new Float64Array(34).fill(NaN),
  };
  function technikApi() {
    const g = ctx.groups && ctx.groups.technik;
    const a = g && g.userData && g.userData.api;
    return a && typeof a === 'object' ? a : null;
  }
  function callTechnik(name, ...args) {
    const a = technikApi();
    const f = a && a[name];
    if (typeof f !== 'function') return undefined;
    try { return f.apply(a, args); } catch (err) { console.warn(`[Orgel] Technik ${name}:`, err); return undefined; }
  }
  function setTechnik(on) {
    on = !!on;
    if (on === tk.on) return false;
    tk.on = on;
    const g = ctx.groups && ctx.groups.technik;
    if (on && (!tk.ghost || tk.ghostGroups !== ctx.groups || tk.ghostExclude !== g)) {
      tk.ghost = createGhoster({ groups: ctx.groups || {}, exclude: g || null });
      tk.ghostGroups = ctx.groups; tk.ghostExclude = g;
    }
    try { if (tk.ghost) { if (on) tk.ghost.apply(); else tk.ghost.restore(); } } catch (err) { console.warn('[Orgel] Durchsicht:', err); }
    callTechnik('setActive', on);
    if (g && typeof g === 'object' && 'visible' in g) g.visible = on; // the technik group is shown exactly while the mode is on
    if (on) populateTechnik();
    syncTechnikUI();
    tk.labelsDirty = true;
    requestShadow(0.2);
    requestRender(1);
    status(on ? `Technik-Modus: ${tk.systems.map((s) => s.label).join(', ') || 'Durchsicht'}` : 'Technik-Modus aus');
    return true;
  }
  const toggleTechnik = () => setTechnik(!tk.on);
  /** read stations / systems / facts from the api (once per api object) and build the sheet content */
  function populateTechnik() {
    const api = technikApi();
    if (tk.populated && tk.api === api) return;
    tk.populated = true; tk.api = api;
    tk.systems = technikSystems(api);
    tk.stations = technikStations(api);
    tk.presets = technikPresets(api);
    tk.index = -1;
    tk.hidden.clear();
    try { buildTechnikContent(api); } catch (err) { console.warn('[Orgel] Technik-Tafel:', err); }
  }
  function sysOf(id) { return tk.systems.find((s) => s.id === id) || null; }
  function setSystemVisible(id, on) {
    on = !!on;
    if (on) tk.hidden.delete(id); else tk.hidden.add(id);
    callTechnik('setSystemVisible', id, on);
    for (const L of tk.labels) if (L.st.system === id) L.off = !on;
    for (const b of ui.tkStationBtns || []) if (b && b.getAttribute('data-system') === id) b.classList.toggle('rah-off', !on);
    for (const cb of ui.tkChecks || []) if (cb.getAttribute('data-system') === id && cb.checked !== on) cb.checked = on;
    tk.labelsDirty = true;
    requestShadow(0.2);
    requestRender(0.5);
  }
  function selectStation(i, { fly = true, focus = false } = {}) {
    const st = tk.stations[i];
    if (!st) return false;
    tk.index = i;
    const sys = sysOf(st.system);
    if (ui.tkDetail) {
      ui.tkDetail.style.setProperty?.('--sys', sys ? sys.color : '#d9a441');
      ui.tkDetailSys.textContent = sys ? sys.label : st.system;
      ui.tkDetailTitle.textContent = st.title;
      ui.tkDetailText.textContent = st.text || '';
    }
    if (ui.tkCounter) ui.tkCounter.textContent = `${i + 1} / ${tk.stations.length}`;
    (ui.tkStationBtns || []).forEach((b, k) => { if (!b) return; if (k === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    for (const L of tk.labels) L.el.classList.toggle('rah-cur', L.st === st);
    if (focus && ui.tkStationBtns && ui.tkStationBtns[i]) ui.tkStationBtns[i].focus();
    if (fly && st.view) flyTo(st.view);
    return true;
  }
  function tourStep(dir, focus = false) {
    const n = tk.stations.length;
    if (!n) return false;
    const i = tk.index < 0 ? (dir > 0 ? 0 : n - 1) : (tk.index + (dir > 0 ? 1 : -1) + n) % n;
    return selectStation(i, { fly: true, focus });
  }
  function technikAnimating() {
    if (!tk.on) return false;
    const a = technikApi();
    if (a && typeof a.isAnimating === 'function') { try { return !!a.isAnimating(); } catch { return true; } }
    return !!a; // unknown: the module animates itself while active -> keep rendering
  }
  function syncTechnikUI() {
    const act = ui.acts.get('technik');
    if (act) {
      act.classList.toggle('rah-on', tk.on);
      act.title = tk.on ? `Technik (Modus an, ${TECHNIK_KEY} schaltet aus)` : MAIN_ACTIONS.find((a) => a.id === 'technik').title;
    }
    if (ui.tkSwitch) ui.tkSwitch.setAttribute('aria-checked', tk.on ? 'true' : 'false');
    if (ui.tkBody) ui.tkBody.hidden = !tk.on;
    if (ui.tkOffNote) ui.tkOffNote.hidden = tk.on;
    if (ui.tkLabels) ui.tkLabels.hidden = !tk.on;
    if (ui.tkPresets) ui.tkPresets.hidden = !tk.on || !tk.presets.length;
  }
  // DOM markers projected from station.position (one late updater; only while the mode is on)
  function updateTechnikLabels() {
    if (!tk.on || !tk.labels.length) return;
    if (typeof camera.updateMatrixWorld === 'function') camera.updateMatrixWorld();
    const v = camera.matrixWorldInverse && camera.matrixWorldInverse.elements;
    const p = camera.projectionMatrix && camera.projectionMatrix.elements;
    if (!v || !p) return;
    const w = vw(), h = vh();
    const s = tk.sig;
    let same = !tk.labelsDirty && s[32] === w && s[33] === h;
    for (let i = 0; i < 16 && same; i++) same = s[i] === v[i] && s[16 + i] === p[i];
    if (same) return;
    for (let i = 0; i < 16; i++) { s[i] = v[i]; s[16 + i] = p[i]; }
    s[32] = w; s[33] = h;
    tk.labelsDirty = false;
    for (const L of tk.labels) {
      const q = !L.off && L.st.position ? projectToNdc(L.st.position, v, p) : null;
      const show = !!q && Math.abs(q.x) <= 1.02 && Math.abs(q.y) <= 1.02;
      if (show) L.el.style.transform = `translate(${(((q.x + 1) / 2) * w - 6).toFixed(1)}px, ${(((1 - q.y) / 2) * h - 6).toFixed(1)}px)`;
      if (L.el.hidden === show) L.el.hidden = !show;
    }
  }
  lateUpdaters.push(updateTechnikLabels);

  // ---- case (Gehäuse) -------------------------------------------------------------
  function isCaseHidden() { const g = ctx.groups && ctx.groups.case; return !!(g && g.visible === false); }
  function setCaseHidden(hidden) {
    const g = ctx.groups && ctx.groups.case;
    if (!g) return false;
    g.visible = !hidden;
    if (ui.caseSwitch) ui.caseSwitch.setAttribute('aria-checked', hidden ? 'true' : 'false');
    requestShadow(0.2);
    return true;
  }

  // ---- picking --------------------------------------------------------------
  const raycaster = THREE ? new THREE.Raycaster() : null;
  const ndc = THREE ? new THREE.Vector2() : null;
  const pointers = new Map();
  let controlsWereEnabled = true;
  let hover = null;
  let lastHover = null;
  let tap = null; // pointerdown on empty scene: a short tap there closes the open sheet
  // At the console ("Zum Spieltisch") a single finger on empty space must move a little further
  // before it orbits: OrbitControls gets the pointer as usual, but rotates by 0 until then.
  let orbitGate = null; // { id, x, y, speed }
  const sceneTouches = new Set(); // touch pointers that started on empty space (orbit / pinch)
  function openOrbitGate() {
    if (!orbitGate) return;
    controls.rotateSpeed = orbitGate.speed;
    orbitGate = null;
  }

  function classify(ud) {
    if (!ud || typeof ud !== 'object') return null;
    switch (ud.type) {
      case 'key':
        if (!Number.isFinite(ud.midi)) return null;
        return { type: 'key', midi: ud.midi, manual: Number.isInteger(ud.manual) ? ud.manual : MANUAL_GREAT };
      case 'stop': return STOP_SET.has(ud.id) ? { type: 'stop', id: ud.id } : null;
      case 'coupler': return COUPLER_BY_ID.has(ud.id) ? { type: 'coupler', id: ud.id } : null;
      case 'tremulant': return TREMULANT_IDS.includes(ud.id) ? { type: 'tremulant', id: ud.id } : null;
      case 'piston': return PISTON_IDS.includes(ud.id) ? { type: 'piston', id: ud.id } : null;
      case 'swell': return swell.has(ud.id) ? { type: 'swell', id: ud.id } : null;
      default: return null;
    }
  }

  function pick(clientX, clientY) {
    if (!pickables.length || !raycaster || !dom.getBoundingClientRect) return null;
    const rect = dom.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    let hits;
    try { raycaster.setFromCamera(ndc, camera); hits = raycaster.intersectObjects(pickables, false); } catch { return null; }
    for (const h of hits || []) {
      if (!h || !h.object || h.object.visible === false) continue;
      const c = classify(h.object.userData);
      if (c) return c;
    }
    return null;
  }

  function activate(hit) {
    switch (hit.type) {
      case 'stop': toggleStop(hit.id); break;
      case 'coupler': toggleCoupler(hit.id); break;
      case 'tremulant': toggleTremulant(hit.id); break;
      case 'piston': pressPiston(hit.id); break;
      default: break;
    }
  }

  // Touch rule (always, in every view): a pointer that starts on a pickable (key, drawknob,
  // piston, swell pedal) plays and never orbits; one finger dragged on empty space orbits; two
  // fingers pinch / pan. Every pointer (mouse, pen, each finger) is tracked by its pointerId: two
  // fingers on two keys play two notes; releasing one keeps the other. A pointer that starts on a
  // control disables OrbitControls until the last such pointer is up (this listener runs in the
  // capture phase, before OrbitControls' own pointerdown).
  function onPointerDown(e) {
    dismissStart();
    openOrbitGate(); // a second finger (pinch) or any new pointer never stays gated
    if (e.pointerType === 'mouse' && e.button !== 0) { camAnim = null; tap = null; return; }
    const hit = pick(e.clientX, e.clientY);
    if (!hit) {
      camAnim = null;
      tap = pointers.size ? null : { id: e.pointerId, x: e.clientX, y: e.clientY, t: perfNow() };
      if (e.pointerType === 'touch') {
        if (seat && !pointers.size && !sceneTouches.size && Number.isFinite(controls.rotateSpeed)) {
          orbitGate = { id: e.pointerId, x: e.clientX, y: e.clientY, speed: controls.rotateSpeed };
          controls.rotateSpeed = 0;
        }
        sceneTouches.add(e.pointerId);
      }
      return;
    }
    tap = null;
    if (pointers.size === 0) controlsWereEnabled = controls.enabled;
    controls.enabled = false;
    const source = `ptr${e.pointerId}`;
    const state = { source, key: null, gliss: hit.type === 'key', swell: null, touch: e.pointerType === 'touch' };
    pointers.set(e.pointerId, state);
    try { dom.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    audio.unlock();
    if (hit.type === 'key') {
      state.key = { midi: hit.midi, manual: hit.manual };
      userPress(source, hit.midi, hit.manual);
    } else if (hit.type === 'swell') {
      state.swell = { id: hit.id, y: e.clientY, v: swell.get(hit.id) };
    } else {
      activate(hit);
    }
    showTip(hit, e.clientX, e.clientY);
    if (e.preventDefault) e.preventDefault();
  }

  function onPointerMove(e) {
    const state = pointers.get(e.pointerId);
    if (!state) {
      if (tap && tap.id === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8) tap = null;
      if (orbitGate && orbitGate.id === e.pointerId && Math.hypot(e.clientX - orbitGate.x, e.clientY - orbitGate.y) > CONSOLE_ORBIT_SLOP_PX) openOrbitGate();
      if (e.pointerType !== 'touch' && !e.buttons) hover = { x: e.clientX, y: e.clientY };
      return;
    }
    if (state.swell) {
      setSwell(state.swell.id, state.swell.v + (state.swell.y - e.clientY) / 160);
      showTip({ type: 'swell', id: state.swell.id }, e.clientX, e.clientY);
      return;
    }
    const hit = pick(e.clientX, e.clientY);
    const next = hit && hit.type === 'key' ? hit : null;
    const cur = state.key;
    if (cur && next && cur.midi === next.midi && cur.manual === next.manual) return;
    if (cur) userRelease(state.source, cur.midi, cur.manual);
    state.key = null;
    if (next && state.gliss) {
      state.key = { midi: next.midi, manual: next.manual };
      userPress(state.source, next.midi, next.manual);
    }
  }

  function endPointer(e) {
    const state = pointers.get(e.pointerId);
    if (orbitGate && orbitGate.id === e.pointerId) openOrbitGate();
    sceneTouches.delete(e.pointerId);
    if (!state) {
      if (e.type === 'pointerup' && tap && tap.id === e.pointerId) {
        const ok = Math.hypot(e.clientX - tap.x, e.clientY - tap.y) <= 8 && perfNow() - tap.t < 0.5;
        tap = null;
        if (ok && currentSheet) closeSheet(false);
      }
      return;
    }
    pointers.delete(e.pointerId);
    book.releaseSource(state.source);
    try { dom.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (pointers.size === 0) controls.enabled = controlsWereEnabled;
    if (state.touch) hideTip();
  }

  function onWheel(e) {
    const hit = pick(e.clientX, e.clientY);
    if (hit && hit.type === 'swell') {
      if (e.preventDefault) e.preventDefault();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      setSwell(hit.id, swell.get(hit.id) - Math.sign(e.deltaY || 0) * 0.05);
      showTip(hit, e.clientX, e.clientY);
      return;
    }
    camAnim = null;
  }

  dom.addEventListener('pointerdown', onPointerDown, { capture: true });
  dom.addEventListener('pointermove', onPointerMove);
  dom.addEventListener('pointerup', endPointer);
  dom.addEventListener('pointercancel', endPointer);
  dom.addEventListener('lostpointercapture', endPointer);
  dom.addEventListener('pointerleave', () => { hover = null; lastHover = null; hideTip(); if (!pointers.size && dom.style) dom.style.cursor = ''; });
  dom.addEventListener('wheel', onWheel, { capture: true, passive: false });
  if (dom.style) { dom.style.touchAction = 'none'; }

  updaters.push(() => {
    if (!hover || pointers.size) return;
    const { x, y } = hover;
    hover = null;
    const hit = pick(x, y);
    if (dom.style) dom.style.cursor = hit ? (hit.type === 'swell' ? 'ns-resize' : 'pointer') : '';
    lastHover = hit ? { hit, x, y } : null;
    if (hit) showTip(hit, x, y); else hideTip();
  });

  // ---- tooltip --------------------------------------------------------------
  function describe(hit) {
    switch (hit.type) {
      case 'key': return `<b>${MANUAL_LABELS[hit.manual] ?? ''}</b> · Taste ${noteName(hit.midi)} (MIDI ${hit.midi})`;
      case 'stop': {
        const s = stopById(hit.id);
        const d = derivedInfo(s);
        return `<b>Nr. ${s.number} ${s.name}</b> ${pitchLabel(s)}\n${DIV_DE[s.division]} · ${pitchSpoken(s)}${s.family === 'reed' ? ' · Zunge' : ''}\n${reg.stops.has(s.id) ? 'gezogen' : 'abgestoßen'}${d ? '\n' + d.text : ''}`;
      }
      case 'coupler': { const c = COUPLER_BY_ID.get(hit.id); return `<b>Koppel ${c.number}</b> ${c.name}\n${reg.couplers.has(c.id) ? 'eingeschaltet' : 'ausgeschaltet'}`; }
      case 'tremulant': return `<b>${accessoryLabel(hit.id)}</b>\n${reg.tremulants.has(hit.id) ? 'ein' : 'aus'}`;
      case 'piston': {
        const t = TOGGLE_ACCESSORIES.has(hit.id) ? `\n${combos.isToggleOn(hit.id) ? 'ein' : 'aus'}` : hit.id === 'setter' ? `\n${combos.isArmed() ? 'aktiv' : 'aus'}` : hit.id === 'combination-system' ? `\nEbene ${combos.getLevel()} von ${MEMORY_LEVELS}` : '';
        return `<b>${accessoryLabel(hit.id)}</b>\n${accessoryHint(hit.id)}${combos.isArmed() && ACC_BY_ID.get(hit.id).adjustable ? '\nSetzer aktiv: Klick speichert' : ''}${t}`;
      }
      case 'swell': return `<b>${accessoryLabel(hit.id)}</b>\n${Math.round(swell.get(hit.id) * 100)} % offen · ziehen${touchOnly() ? '' : ' oder Mausrad'}`;
      default: return '';
    }
  }
  function showTip(hit, x, y) {
    if (!ui.tip) return;
    ui.tip.innerHTML = describe(hit);
    ui.tip.hidden = false;
    const w = vw(), h = vh();
    const r = ui.tip.getBoundingClientRect ? ui.tip.getBoundingClientRect() : { width: 200, height: 40 };
    ui.tip.style.left = `${Math.max(4, Math.min(w - r.width - 4, x + 14))}px`;
    ui.tip.style.top = `${Math.max(4, Math.min(h - r.height - 4, y + 16))}px`;
  }
  function hideTip() { if (ui.tip) ui.tip.hidden = true; }

  // ---- computer keyboard --------------------------------------------------
  let octave = 0;
  const codeNotes = new Map(); // event.code -> { midi, manual }
  const baseFor = (manual) => (manual === MANUAL_PEDAL ? PEDAL_KEYBOARD_BASE : KEYBOARD_BASE) + 12 * octave;
  const releaseKbd = () => { for (const { midi, manual } of codeNotes.values()) userRelease('kbd', midi, manual); codeNotes.clear(); };
  function syncOctave() { for (const o of ui.octaveEls || []) o.textContent = noteName(baseFor(activeManual)); }

  function setOctave(o) {
    o = Math.max(-2, Math.min(2, o));
    if (o === octave) return false;
    releaseKbd();
    octave = o;
    syncOctave();
    if (ui.osk && !ui.osk.hidden) scrollOskTo(baseFor(activeManual));
    status(`Oktave: ab ${noteName(baseFor(activeManual))}`);
    return true;
  }
  function setActiveManual(m) {
    if (!Number.isInteger(m) || m < 0 || m > 4) return;
    const changed = m !== activeManual;
    if (changed) { releaseKbd(); releaseOsk(); }
    activeManual = m;
    for (const list of [ui.manualBtns || [], ui.slManualBtns || []]) for (const [i, b] of list.entries()) b.setAttribute('aria-pressed', i === m ? 'true' : 'false');
    syncOctave();
    syncPlaySwell();
    syncSeat();
    if (ui.osk && !ui.osk.hidden && (changed || ui.oskManual !== m)) buildOsk();
    if (seat && changed) flyTo(playView(m), { seat: true }); // "Zum Spieltisch" follows the manual
    status(`Spielt ${MANUAL_LABELS[m]}`);
  }

  function isTyping(target) {
    if (!target || !target.tagName) return false;
    if (target.isContentEditable) return true;
    if (target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return true;
    return target.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button'].includes(target.type);
  }
  const isRange = (t) => t && t.tagName === 'INPUT' && t.type === 'range';
  const isActivatable = (t) => !!(t && t.tagName && /^(BUTTON|A|SUMMARY|INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) || !!(t && t.getAttribute && t.getAttribute('role') === 'slider');

  function nudgeSwell(dir, full) {
    const id = SWELL_BOX_OF_MANUAL[activeManual];
    setSwell(id, full ? (dir > 0 ? 1 : 0) : swell.get(id) + dir * 0.1);
    status(`${accessoryLabel(id)}: ${Math.round(swell.get(id) * 100)} %`);
  }

  function onKeyDown(e) {
    const code = e.code || '';
    const key = e.key || '';
    const target = e.target;
    // search shortcut works everywhere except while typing elsewhere
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === 'k' || key === 'K' || code === 'KeyK')) {
      e.preventDefault(); focusSearch(); return;
    }
    if (isTyping(target)) return; // the search field handles its own keys; no notes while typing
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!e.repeat) dismissStart();

    if (code === TECHNIK_KEY || key === TECHNIK_KEY) { e.preventDefault(); if (!e.repeat) toggleTechnik(); return; }
    if ((key === '/' && !code.startsWith('Digit')) || code === 'NumpadDivide') { e.preventDefault(); focusSearch(); return; }
    if (key === '?') { e.preventDefault(); toggleSheet('hilfe'); return; }
    const mi = KEY_MANUAL_CODES.indexOf(code);
    if (mi >= 0) { e.preventDefault(); if (!e.repeat) setActiveManual(mi); return; }
    if (key === 'Escape') {
      e.preventDefault();
      if (e.repeat) return;
      if (currentSheet) { closeSheet(); return; }
      if (bar.more) { setMoreOpen(false); try { ui.slMore.focus({ preventScroll: true }); } catch { /* ignore */ } return; }
      if (demo.isPlaying()) { demo.stop(); return; }
      pressPiston('general-cancel'); return;
    }
    if ((key === ' ' || code === 'Space') && demo.isPlaying() && !isActivatable(target)) { e.preventDefault(); if (!e.repeat) togglePause(); return; }
    if (key === 'Delete' || code === 'Delete') { e.preventDefault(); if (!e.repeat) pressPiston('general-cancel'); return; }
    if (key === 'Insert' || (key === '*' && !code.startsWith('Digit')) || code === 'NumpadMultiply') { e.preventDefault(); if (!e.repeat) pressPiston('setter'); return; }
    if (key === '+' || code === 'NumpadAdd') { e.preventDefault(); if (!e.repeat) pressPiston('sequencer-advance-great'); return; }
    if (key === '-' || code === 'NumpadSubtract') { e.preventDefault(); if (!e.repeat) pressPiston('sequencer-back-swell'); return; }
    if ((key === 'PageUp' || key === 'PageDown') && !isRange(target)) { e.preventDefault(); nudgeSwell(key === 'PageUp' ? 1 : -1, e.shiftKey); return; }
    let di = KEY_DIGIT_CODES.indexOf(code);
    if (di < 0) di = NUMPAD_CODES.indexOf(code);
    if (di >= 0) {
      e.preventDefault();
      if (e.repeat) return;
      audio.unlock();
      const id = e.shiftKey ? divisionalPistonFor(activeManual, di + 1) : `general-piston-${di + 1}`;
      if (id) pressPiston(id);
      return;
    }
    const known = code in KEY_NOTE_OFFSETS || code === KEY_OCTAVE_DOWN || code === KEY_OCTAVE_UP;
    if (!known) return;
    e.preventDefault();
    if (e.repeat) return;
    audio.unlock();
    if (code in KEY_NOTE_OFFSETS) {
      if (codeNotes.has(code)) return;
      const midi = baseFor(activeManual) + KEY_NOTE_OFFSETS[code];
      const max = activeManual === MANUAL_PEDAL ? PEDAL_MAX : MANUAL_MAX;
      if (midi < MANUAL_MIN || midi > max) return;
      codeNotes.set(code, { midi, manual: activeManual });
      userPress('kbd', midi, activeManual);
    } else if (code === KEY_OCTAVE_DOWN) setOctave(octave - 1);
    else setOctave(octave + 1);
  }
  function onKeyUp(e) {
    const n = codeNotes.get(e.code);
    if (!n) return;
    codeNotes.delete(e.code);
    userRelease('kbd', n.midi, n.manual);
  }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  function panic() {
    codeNotes.clear();
    releaseUserNotes();
    oskPtr.clear();
    openOrbitGate();
    sceneTouches.clear();
    if (pointers.size) { pointers.clear(); controls.enabled = controlsWereEnabled; }
  }
  window.addEventListener('blur', panic);
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      demo.stop(); panic(); audio.allNotesOff();
    });
  }
  const gestureUnlock = () => audio.unlock();
  window.addEventListener('pointerdown', gestureUnlock, { capture: true });
  window.addEventListener('pointerup', gestureUnlock, { capture: true });
  window.addEventListener('touchend', gestureUnlock, { capture: true, passive: true });

  // ---- Web MIDI (optional) ------------------------------------------------
  let midiAccess = null;
  const midiConn = { state: typeof navigator !== 'undefined' && navigator.requestMIDIAccess ? 'idle' : 'unsupported', names: [] };
  function onMidiMessage(msg) {
    const d = msg.data;
    if (!d || d.length < 2) return;
    const cmd = d[0] & 0xf0;
    const ch = d[0] & 0x0f;
    const manual = ch === 0 ? activeManual : ch <= 4 ? ch - 1 : ch === 5 ? MANUAL_PEDAL : activeManual;
    const note = d[1];
    const vel = d.length > 2 ? d[2] : 0;
    const max = manual === MANUAL_PEDAL ? PEDAL_MAX : MANUAL_MAX;
    if (cmd === 0x90 && vel > 0) { if (note >= MANUAL_MIN && note <= max) userPress('midi', note, manual); }
    else if (cmd === 0x80 || cmd === 0x90) {
      for (let m = 0; m <= 4; m++) userRelease('midi', note, m);
    }
  }
  function hookMidiInputs() {
    if (!midiAccess) return;
    const names = [];
    try { midiAccess.inputs.forEach((input) => { input.onmidimessage = onMidiMessage; names.push(String(input.name || 'MIDI-Gerät')); }); } catch { /* ignore */ }
    midiConn.names = names;
    midiConn.state = names.length ? 'connected' : 'none';
    syncMidi();
  }
  async function connectMidi() {
    if (typeof navigator === 'undefined' || !navigator.requestMIDIAccess) { midiConn.state = 'unsupported'; syncMidi(); return; }
    if (midiAccess) { hookMidiInputs(); return; }
    midiConn.state = 'pending'; syncMidi();
    try {
      midiAccess = await navigator.requestMIDIAccess({ sysex: false });
      midiAccess.onstatechange = () => { book.releaseSource('midi'); hookMidiInputs(); };
      hookMidiInputs();
    } catch {
      midiAccess = null;
      midiConn.state = 'denied'; syncMidi();
    }
  }
  /** status text of the MIDI keyboard connection */
  function midiStatus() {
    switch (midiConn.state) {
      case 'unsupported': return 'MIDI: vom Browser nicht unterstützt';
      case 'pending': return 'MIDI: verbinde …';
      case 'connected': return `MIDI verbunden: ${midiConn.names.join(', ')}`;
      case 'none': return 'MIDI: kein Gerät gefunden';
      case 'denied': return 'MIDI: nicht erlaubt';
      default: return 'MIDI-Keyboard verbinden';
    }
  }
  function syncMidi() {
    for (const b of ui.midiBtns || []) {
      b.textContent = midiStatus();
      b.disabled = midiConn.state === 'unsupported' || midiConn.state === 'pending';
      b.setAttribute('aria-pressed', midiConn.state === 'connected' ? 'true' : 'false');
      b.title = midiConn.state === 'connected' || midiConn.state === 'none' ? 'Erneut nach MIDI-Geräten suchen' : 'MIDI-Keyboard verbinden (Kanal 1 spielt das gewählte Manual)';
    }
  }
  (async () => {
    try {
      if (typeof navigator === 'undefined' || !navigator.requestMIDIAccess) return;
      const st = await navigator.permissions?.query({ name: 'midi' });
      if (st && st.state === 'granted') connectMidi();
    } catch { /* fail silently */ }
  })();

  // ---- status toast -----------------------------------------------------------
  let statusTimer = null;
  function status(msg, { error = false, ms = 2600 } = {}) {
    if (!ui.toast) return;
    ui.toast.textContent = msg;
    ui.toast.classList.toggle('rah-err', !!error);
    ui.toast.classList.remove('rah-gone');
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { if (ui.toast) ui.toast.classList.add('rah-gone'); }, ms);
  }
  function syncControl(kind, id, value) {
    const list = ui.controls.get(`${kind}:${id}`);
    if (list) {
      for (const node of list) {
        if (kind === 'swell') {
          const v = Math.round(value * 100);
          if (+node.input.value !== v) node.input.value = String(v);
          node.input.setAttribute('aria-valuetext', `${v} % offen`);
          node.out.textContent = `${v} %`;
        } else node.setAttribute('aria-pressed', value ? 'true' : 'false');
      }
    }
    if (kind === 'stop' || kind === 'coupler' || kind === 'tremulant') countersDirty = true;
  }
  function flashControl(kind, id) {
    const list = ui.controls.get(`${kind}:${id}`);
    if (!list) return;
    for (const node of list) { node.classList.remove('rah-flash'); void node.offsetWidth; node.classList.add('rah-flash'); }
  }
  function syncPlaySwell() {
    if (!ui.pbSwell) return;
    const id = SWELL_BOX_OF_MANUAL[activeManual];
    const v = Math.round((swell.get(id) ?? 0) * 100);
    ui.pbSwell.setAttribute('data-swell', id);
    if (+ui.pbSwell.value !== v) ui.pbSwell.value = String(v);
    ui.pbSwell.setAttribute('aria-label', `${accessoryLabel(id)} (Schweller des gewählten Manuals)`);
    ui.pbSwell.setAttribute('aria-valuetext', `${v} % offen`);
    ui.pbSwellOut.textContent = `${v} %`;
    ui.pbSwellLbl.textContent = id === 'swell-swell-pedal' ? 'Schweller' : `Schweller ${id === 'solo-swell-pedal' ? 'Solo' : 'Orch.'}`;
  }
  let countersDirty = true;
  let lastSounding = -1;
  function updateCounters() {
    if (!ui.count) return;
    const n = reg.stops.size;
    const p = tracker.sounding();
    if (!countersDirty && p === lastSounding) return;
    const regChanged = countersDirty;
    countersDirty = false; lastSounding = p;
    ui.count.innerHTML = `<b>${n}</b> von ${STOPS.length} Registern · <b>${p.toLocaleString('de-DE')}</b> Pfeifen klingen`;
    if (!regChanged) return;
    for (const [div, badge] of ui.tabs) {
      const c = div === 'koppeln' ? reg.couplers.size : STOPS.filter((s) => s.division === div && reg.stops.has(s.id)).length;
      badge.textContent = c ? String(c) : '';
    }
    for (const b of ui.quickBtns || []) {
      const id = b.getAttribute('data-quick');
      if (id !== 'aus') b.setAttribute('aria-pressed', quickMatches(id) ? 'true' : 'false');
    }
  }
  updaters.push(updateCounters);
  function updateLevel() {
    const list = ui.controls.get('piston:combination-system');
    if (list) for (const node of list) { const p = node.querySelector('.rah-p'); if (p) p.textContent = `Ebene ${combos.getLevel()} / ${MEMORY_LEVELS}`; }
  }

  // ---- sheets: one at a time --------------------------------------------------------
  let currentSheet = null;
  function openSheet(id) {
    if (!SHEETS.includes(id) || !ui.sheets.has(id)) return false;
    if (currentSheet === id) return true;
    for (const [sid, node] of ui.sheets) node.hidden = sid !== id;
    currentSheet = id;
    for (const [aid, b] of ui.acts) b.setAttribute('aria-expanded', aid === id ? 'true' : 'false');
    if (ui.root) ui.root.setAttribute('data-sheet', id);
    if (isPhone() && bar.more) { bar.more = false; syncBar(); } // phones: the Spielleiste collapses to its primary row
    const sheet = ui.sheets.get(id);
    sheet.style.transform = '';
    syncLayout();
    try { sheet.focus({ preventScroll: true }); } catch { /* ignore */ }
    if (id === 'technik' && !tk.populated) populateTechnik();
    requestRender(0.2);
    return true;
  }
  function closeSheet(refocus = true) {
    if (!currentSheet) return false;
    const id = currentSheet;
    const sheet = ui.sheets.get(id);
    const hadFocus = !!(sheet && typeof document !== 'undefined' && sheet.contains && sheet.contains(document.activeElement));
    sheet.hidden = true;
    currentSheet = null;
    for (const b of ui.acts.values()) b.setAttribute('aria-expanded', 'false');
    if (ui.root) ui.root.removeAttribute('data-sheet');
    syncLayout();
    if (refocus && hadFocus) ui.acts.get(id)?.focus();
    requestRender(0.2);
    return true;
  }
  const toggleSheet = (id) => (currentSheet === id ? closeSheet() : openSheet(id));
  function focusSearch() {
    if (!ui.search) return;
    openSheet('register');
    ui.search.focus();
    if (ui.search.select) ui.search.select();
  }
  function selectTab(id, focus = false) {
    if (!ui.tabEls) return;
    for (const { tab, panel, id: tid } of ui.tabEls) {
      const on = tid === id;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
      panel.hidden = !on;
      if (on && focus) tab.focus();
    }
    store.set('rah-orgel-tab', id);
  }
  /** show the home of a control in the Register sheet (division tab or "Erweitert" section) */
  function revealControl(kind, id) {
    const tab = PANEL_LAYOUT.find((t) => t.groups.some((g) => g.items.some((i) => i.kind === kind && i.id === id)));
    if (tab && !tab.advanced) selectTab(tab.id);
    if (tab && tab.advanced) { if (ui.adv) ui.adv.open = true; const f = ui.advFolds && ui.advFolds.get(tab.id); if (f) f.open = true; }
    const node = (ui.controls.get(`${kind}:${id}`) || [])[0];
    if (node) {
      const n = node.input ? node.input : node;
      try { n.scrollIntoView({ block: 'nearest' }); } catch { /* ignore */ }
      if (n.classList) { n.classList.remove('rah-flash'); void n.offsetWidth; n.classList.add('rah-flash'); }
    }
  }
  function operate(hit) {
    audio.unlock();
    switch (hit.type) {
      case 'stop': toggleStop(hit.id); status(`${stopLabel(stopById(hit.id))}: ${reg.stops.has(hit.id) ? 'gezogen' : 'abgestoßen'}`); break;
      case 'coupler': toggleCoupler(hit.id); status(`${COUPLER_BY_ID.get(hit.id).name}: ${reg.couplers.has(hit.id) ? 'ein' : 'aus'}`); break;
      case 'tremulant': toggleTremulant(hit.id); status(`${accessoryLabel(hit.id)}: ${reg.tremulants.has(hit.id) ? 'ein' : 'aus'}`); break;
      case 'piston': pressPiston(hit.id); break;
      case 'swell': { const v = swell.get(hit.id) >= 0.5 ? 0 : 1; setSwell(hit.id, v); break; }
      default: break;
    }
  }

  // ---- start card ------------------------------------------------------------------
  // First run only: after the card (any first interaction dismisses it) the ▶ button is briefly
  // highlighted and, on devices with a hardware keyboard, the key legend is shown once.
  let started = !!store.get(START_STORAGE_KEY);
  let pulseTimer = null;
  function dismissStart() {
    if (started) return;
    started = true;
    store.set(START_STORAGE_KEY, '1');
    if (ui.start) ui.start.hidden = true;
    if (ui.slPP) {
      ui.slPP.classList.add('rah-pulse');
      clearTimeout(pulseTimer);
      pulseTimer = setTimeout(() => ui.slPP.classList.remove('rah-pulse'), 4800);
    }
    if (ui.legend && !touchOnly() && !store.get(LEGEND_STORAGE_KEY)) {
      store.set(LEGEND_STORAGE_KEY, '1'); // once
      ui.legend.hidden = false;
      syncLayout();
    }
  }

  // ---- DOM builders ----------------------------------------------------------------
  function makeControl(item) {
    const reg_ = (node) => { const k = `${item.kind}:${item.id}`; if (!ui.controls.has(k)) ui.controls.set(k, []); ui.controls.get(k).push(node); };
    if (item.kind === 'swell') {
      const label = accessoryLabel(item.id);
      const v = Math.round(swell.get(item.id) * 100);
      const input = el('input', { type: 'range', min: '0', max: '100', step: '1', value: String(v), 'aria-label': label, 'aria-valuetext': `${v} % offen`, 'data-swell': item.id });
      const out = el('output', { text: `${v} %` });
      input.addEventListener('input', () => setSwell(item.id, input.value / 100));
      const wrap = el('label', { class: 'rah-slider', title: `${label}: 0 % = geschlossen (≈ −22 dB, dunkler), 100 % = offen` }, [el('span', { text: label.replace('Schwelltritt ', '') }), input, out]);
      reg_({ input, out });
      return wrap;
    }
    let name = '', sub = '', title = '', cls = 'rah-ctl', pressed = null, extra = {};
    if (item.kind === 'stop') {
      const s = stopById(item.id);
      const d = derivedInfo(s);
      name = s.name;
      sub = `${pitchLabel(s) || (s.percussion ? 'Schlagwerk' : '')}<i> · ${s.number}</i>${d ? ` <i>${d.short}</i>` : ''}`;
      title = `Nr. ${s.number} ${s.name} ${pitchLabel(s)} – ${DIV_DE[s.division]}${s.family === 'reed' ? ' – Zungenregister' : ''}${d ? '\n' + d.text : ''}${s.note ? '\n' + s.note : ''}`;
      if (s.family === 'reed') cls += ' rah-reed';
      pressed = reg.stops.has(s.id);
    } else if (item.kind === 'coupler') {
      const c = COUPLER_BY_ID.get(item.id);
      name = c.name;
      sub = `<i>Koppel ${c.number}</i>${c.filter ? ' · Teil' : ''}`;
      title = `Koppel ${c.number}: ${c.name}${c.note ? '\n' + c.note : ''}`;
      pressed = reg.couplers.has(c.id);
    } else if (item.kind === 'tremulant') {
      name = accessoryLabel(item.id);
      sub = `<i>${ACC_BY_ID.get(item.id).number}</i>`;
      title = `${name}: wirkt auf das ${DIV_DE[ACC_BY_ID.get(item.id).division]}`;
      pressed = reg.tremulants.has(item.id);
    } else {
      const a = ACC_BY_ID.get(item.id);
      name = accessoryLabel(a);
      sub = accessoryHint(a).split(':')[0];
      if (a.id === 'combination-system') sub = `Ebene ${combos.getLevel()} / ${MEMORY_LEVELS}`;
      title = `${name} – ${accessoryHint(a)}${a.note ? '\n' + a.note : ''}`;
      cls += ' rah-piston';
      extra = { 'data-adjustable': a.adjustable ? '1' : '0' };
      if (a.id === 'setter') pressed = combos.isArmed();
      else if (TOGGLE_ACCESSORIES.has(a.id)) pressed = combos.isToggleOn(a.id);
    }
    const btn = el('button', {
      class: cls, type: 'button', title, tabindex: '-1', 'data-rove': '1', 'data-kind': item.kind, 'data-id': item.id,
      'aria-pressed': pressed === null ? undefined : (pressed ? 'true' : 'false'), ...extra,
    }, [el('span', { class: 'rah-k', 'aria-hidden': 'true' }), el('span', { class: 'rah-n', text: name }), el('span', { class: 'rah-p', html: sub })]);
    btn.setAttribute('aria-label', title.split('\n')[0]);
    btn.addEventListener('click', () => operate({ type: item.kind, id: item.id }));
    reg_(btn);
    return btn;
  }

  function rove(group) {
    const items = () => [...group.querySelectorAll('[data-rove]')];
    const first = items()[0];
    if (first) first.tabIndex = 0;
    group.addEventListener('focusin', (e) => {
      if (!e.target.hasAttribute || !e.target.hasAttribute('data-rove')) return;
      for (const it of items()) it.tabIndex = it === e.target ? 0 : -1;
    });
    group.addEventListener('keydown', (e) => {
      const list = items();
      const i = list.indexOf(document.activeElement);
      if (i < 0) return;
      let cols = 1;
      const top = list[0].offsetTop;
      while (cols < list.length && list[cols].offsetTop === top) cols++;
      let j = i;
      switch (e.key) {
        case 'ArrowRight': j = i + 1; break;
        case 'ArrowLeft': j = i - 1; break;
        case 'ArrowDown': j = i + cols; break;
        case 'ArrowUp': j = i - cols; break;
        case 'Home': j = 0; break;
        case 'End': j = list.length - 1; break;
        default: return;
      }
      e.preventDefault();
      j = Math.max(0, Math.min(list.length - 1, j));
      list[j].focus();
    });
  }
  function groupsInto(container, t) {
    for (const g of t.groups) {
      const gid = `rah-g-${t.id}-${g.label.replace(/[^a-z]/gi, '')}`;
      const sec = el('div', { class: 'rah-group' }, [el('div', { class: 'rah-group-h', id: gid, text: g.label })]);
      const sliders = g.items.filter((i) => i.kind === 'swell');
      const btns = g.items.filter((i) => i.kind !== 'swell');
      if (btns.length) {
        const grid = el('div', { class: 'rah-grid', role: 'group', 'aria-labelledby': gid });
        for (const it of btns) grid.append(makeControl(it));
        rove(grid);
        sec.append(grid);
      }
      for (const it of sliders) sec.append(makeControl(it));
      if (t.id === 'spielhilfen' && g.label === 'Setzer & Sequenzer') {
        const reset = el('button', { class: 'rah-btn', type: 'button', text: 'Werkseinstellung dieser Ebene', style: 'margin-top:8px' });
        reset.addEventListener('click', () => combos.resetLevel());
        sec.append(reset);
      }
      container.append(sec);
    }
  }
  const smallBtn = (text, title, fn, cls = 'rah-btn') => { const b = el('button', { class: cls, type: 'button', text, title }); b.addEventListener('click', fn); return b; };
  function quickRow(cls = 'rah-btn') {
    return QUICK_REGISTRATIONS.map((q) => {
      const b = el('button', { class: cls, type: 'button', text: q.label, title: q.title, 'data-quick': q.id, 'aria-pressed': q.id === 'aus' ? undefined : 'false' });
      b.addEventListener('click', () => quickRegistration(q.id));
      (ui.quickBtns ||= []).push(b);
      return b;
    });
  }
  function midiButton(cls = 'rah-btn') {
    const b = el('button', { class: `${cls} rah-midi`, type: 'button', 'data-midi-btn': '1' });
    b.addEventListener('click', () => connectMidi());
    (ui.midiBtns ||= []).push(b);
    return b;
  }
  function manualButtons(cls) {
    return MANUAL_LABELS.map((label, i) => {
      const b = el('button', { class: cls, type: 'button', 'aria-pressed': i === activeManual ? 'true' : 'false', 'aria-label': label, title: `${label} spielen (F${i + 1})`, 'data-manual': String(i) },
        [el('kbd', { class: 'rah-hint-kbd', text: `F${i + 1}` }), el('span', { class: 'rah-full', text: label }), el('span', { class: 'rah-short', 'aria-hidden': 'true', text: MANUAL_ROMAN[i] })]);
      b.addEventListener('click', () => setActiveManual(i));
      return b;
    });
  }
  function octaveGroup() {
    const out = el('b', { text: noteName(baseFor(activeManual)), 'aria-live': 'polite' });
    (ui.octaveEls ||= []).push(out);
    const dn = smallBtn('−', 'Oktave tiefer (Y)', () => setOctave(octave - 1), 'rah-btn rah-icon');
    const up = smallBtn('+', 'Oktave höher (X)', () => setOctave(octave + 1), 'rah-btn rah-icon');
    dn.setAttribute('aria-label', 'Oktave tiefer'); up.setAttribute('aria-label', 'Oktave höher');
    return el('span', { class: 'rah-oct', role: 'group', 'aria-label': 'Oktave' }, [dn, out, up]);
  }

  function buildSearch() {
    const wrap = el('div', { class: 'rah-search' });
    const input = el('input', {
      type: 'search', placeholder: 'Register suchen…', 'aria-label': 'Register suchen (/ oder Strg+K)',
      role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'rah-results', 'aria-autocomplete': 'list', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search',
    });
    const list = el('ul', { class: 'rah-results', id: 'rah-results', role: 'listbox', 'aria-label': 'Suchergebnisse' });
    list.hidden = true;
    let hits = [];
    let sel = 0;
    const isOn = (h) => (h.type === 'stop' ? reg.stops.has(h.id) : h.type === 'coupler' ? reg.couplers.has(h.id) : h.type === 'tremulant' ? reg.tremulants.has(h.id) : false);
    const render = () => {
      list.textContent = '';
      hits.forEach((h, i) => {
        const li = el('li', { role: 'option', id: `rah-hit-${i}`, 'aria-selected': i === sel ? 'true' : 'false' }, [
          el('span', { text: h.label }), el('span', { class: 'rah-on', text: h.type === 'piston' ? 'Kolben' : h.type === 'swell' ? 'Schweller' : isOn(h) ? 'ein' : '' }),
        ]);
        li.addEventListener('pointerdown', (e) => { e.preventDefault(); run(h); });
        list.append(li);
      });
      list.hidden = !hits.length;
      input.setAttribute('aria-expanded', hits.length ? 'true' : 'false');
      if (hits.length) input.setAttribute('aria-activedescendant', `rah-hit-${sel}`); else input.removeAttribute('aria-activedescendant');
    };
    const run = (h) => {
      if (!h) return;
      operate(h);
      revealControl(h.type, h.id);
      render();
    };
    input.addEventListener('input', () => { hits = searchControls(input.value, 10); sel = 0; render(); });
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'ArrowDown') { e.preventDefault(); if (hits.length) { sel = (sel + 1) % hits.length; render(); } }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (hits.length) { sel = (sel - 1 + hits.length) % hits.length; render(); } }
      else if (e.key === 'Enter') {
        e.preventDefault();
        const v = input.value.trim();
        if (/^\d+$/.test(v)) {
          const s = STOP_BY_NUMBER.get(+v);
          if (s) { run({ type: 'stop', id: s.id }); input.select(); } else status(`Kein Register Nr. ${v}`);
        } else run(hits[sel]);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (input.value) { input.value = ''; hits = []; render(); } else input.blur();
      }
    });
    input.addEventListener('keyup', (e) => e.stopPropagation());
    input.addEventListener('blur', () => setTimeout(() => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); }, 120));
    input.addEventListener('focus', () => { if (hits.length) render(); });
    wrap.append(input, list);
    ui.search = input;
    return wrap;
  }

  /** a sheet: head (handle, title, subtitle, ✕) + scrolling body; on phones the head drags it down to close */
  function makeSheet(id, sub = null) {
    const titleId = `rah-sheet-${id}-h`;
    const close = el('button', { class: 'rah-close', type: 'button', 'aria-label': `${SHEET_TITLES[id]} schließen`, title: 'Schließen (Esc)', text: '✕' });
    close.addEventListener('click', () => closeSheet());
    const head = el('div', { class: 'rah-sheet-head' }, [el('span', { class: 'rah-handle', 'aria-hidden': 'true' }), el('div', {}, [el('h2', { id: titleId, text: SHEET_TITLES[id] }), sub]), close]);
    const body = el('div', { class: 'rah-sheet-body' });
    const sheet = el('section', { class: 'rah-sheet rah-glass', id: `rah-sheet-${id}`, role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': titleId, tabindex: '-1', 'data-sheet': id }, [head, body]);
    sheet.hidden = true;
    // drag the head down (phone bottom sheets) to close
    let drag = null;
    head.addEventListener('pointerdown', (e) => {
      if (!isPhone() || !isPortrait() || (e.target && e.target.closest && e.target.closest('button'))) return;
      drag = { id: e.pointerId, y: e.clientY, dy: 0 };
      try { head.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    });
    head.addEventListener('pointermove', (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      drag.dy = Math.max(0, e.clientY - drag.y);
      sheet.style.transform = drag.dy ? `translateY(${drag.dy}px)` : '';
    });
    const endDrag = (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const dy = drag.dy; drag = null;
      sheet.style.transform = '';
      if (dy > 72) closeSheet();
    };
    head.addEventListener('pointerup', endDrag);
    head.addEventListener('pointercancel', endDrag);
    ui.sheets.set(id, sheet);
    return { sheet, body };
  }

  function buildUI() {
    if (!hasDOM) return;
    const host = document.getElementById('ui');
    if (!host) return;
    if (!document.getElementById('rah-style')) document.head.append(el('style', { id: 'rah-style', text: CSS }));
    const root = el('div', { class: 'rah-root' });
    ui.root = root;
    // Technik markers: lowest layer, above the canvas only
    ui.tkLabels = el('div', { class: 'rah-tk-labels' });
    ui.tkLabels.hidden = true;
    root.append(ui.tkLabels);

    // ---- app bar
    const nav = el('nav', { class: 'rah-nav', 'aria-label': 'Hauptmenü' });
    for (const a of MAIN_ACTIONS) {
      const b = el('button', { class: 'rah-act', type: 'button', title: a.title, 'data-action': a.id, 'aria-expanded': 'false', 'aria-controls': `rah-sheet-${a.id}` }, [icon(a.icon), el('span', { text: a.label })]);
      b.addEventListener('click', () => { audio.unlock(); dismissStart(); toggleSheet(a.id); });
      ui.acts.set(a.id, b);
      nav.append(b);
    }
    const q = el('button', { class: 'rah-act rah-q', type: 'button', title: 'Hilfe (?)', 'aria-label': 'Hilfe', 'aria-expanded': 'false', 'aria-controls': 'rah-sheet-hilfe', 'data-action': 'hilfe' }, [icon('help')]);
    q.addEventListener('click', () => { dismissStart(); toggleSheet('hilfe'); });
    ui.acts.set('hilfe', q);
    nav.append(q);
    ui.appbar = el('header', { class: 'rah-appbar rah-glass' }, [el('h1', { class: 'rah-brand', html: 'Royal Albert Hall <b>·</b> Orgel' }), nav]);

    // ---- Register
    {
      ui.count = el('small', { 'aria-live': 'off' });
      const { body } = makeSheet('register', ui.count);
      body.append(el('div', { class: 'rah-sec' }, [buildSearch()]));
      body.append(el('div', { class: 'rah-sec' }, [el('h3', { class: 'rah-sec-h', text: 'Fertige Registrierungen' }), el('div', { class: 'rah-quick', role: 'group', 'aria-label': 'Fertige Registrierungen' }, quickRow())]));
      ui.manualBtns = manualButtons('rah-btn');
      body.append(el('div', { class: 'rah-sec' }, [el('h3', { class: 'rah-sec-h', text: 'Gespielt wird' }),
        el('div', { class: 'rah-seg', role: 'group', 'aria-label': 'Manual für Tastatur, Bildschirm-Tastatur und MIDI-Kanal 1' }, ui.manualBtns)]));
      // divisions
      const tablist = el('div', { class: 'rah-tabs', role: 'tablist', 'aria-label': 'Werke' });
      const panels = el('div', { class: 'rah-tabpanels' });
      ui.tabEls = [];
      const divTabs = PANEL_LAYOUT.filter((t) => !t.advanced);
      for (const t of divTabs) {
        const badge = el('span', { class: 'rah-badge' });
        const tab = el('button', { class: 'rah-tab', type: 'button', role: 'tab', id: `rah-tab-${t.id}`, 'aria-controls': `rah-tp-${t.id}`, 'aria-selected': 'false', tabindex: '-1', title: t.title }, [t.label, badge]);
        ui.tabs.set(t.id, badge);
        const tp = el('div', { class: 'rah-tabpanel', role: 'tabpanel', id: `rah-tp-${t.id}`, 'aria-labelledby': `rah-tab-${t.id}` });
        tp.hidden = true;
        groupsInto(tp, t);
        tab.addEventListener('click', () => selectTab(t.id));
        tab.addEventListener('keydown', (e) => {
          const idx = ui.tabEls.findIndex((x) => x.id === t.id);
          let j = null;
          if (e.key === 'ArrowRight') j = (idx + 1) % ui.tabEls.length;
          else if (e.key === 'ArrowLeft') j = (idx - 1 + ui.tabEls.length) % ui.tabEls.length;
          else if (e.key === 'Home') j = 0;
          else if (e.key === 'End') j = ui.tabEls.length - 1;
          if (j === null) return;
          e.preventDefault();
          selectTab(ui.tabEls[j].id, true);
        });
        tablist.append(tab);
        panels.append(tp);
        ui.tabEls.push({ id: t.id, tab, panel: tp });
      }
      body.append(el('div', { class: 'rah-sec' }, [el('h3', { class: 'rah-sec-h', text: 'Register nach Werken' }), tablist, panels]));
      let startTab = 'great';
      const s = store.get('rah-orgel-tab');
      if (s && divTabs.some((t) => t.id === s)) startTab = s;
      selectTab(startTab);
      // advanced
      const kopBadge = el('span', { class: 'rah-badge' });
      ui.tabs.set('koppeln', kopBadge);
      ui.adv = el('details', { class: 'rah-adv' }, [el('summary', {}, [el('span', {}, ['Erweitert', el('small', { text: 'Koppeln, Kolben, Setzer, Schweller, MIDI' })])])]);
      ui.advFolds = new Map();
      for (const t of PANEL_LAYOUT.filter((x) => x.advanced)) {
        const f = el('details', { class: 'rah-fold', 'data-section': t.id }, [el('summary', { title: t.title }, [el('span', {}, [t.label, t.id === 'koppeln' ? el('span', {}, [' ', kopBadge]) : null])])]);
        groupsInto(f, t);
        ui.advFolds.set(t.id, f);
        ui.adv.append(f);
      }
      ui.adv.append(el('details', { class: 'rah-fold', 'data-section': 'midi' }, [el('summary', { text: 'MIDI-Gerät' }),
        el('p', { class: 'rah-note', text: 'Kanal 1 spielt das gewählte Manual, Kanal 2–5 Choir, Great, Swell, Solo, Kanal 6 das Pedal.' }), midiButton()]));
      body.append(ui.adv);
    }

    // ---- Ansicht
    {
      const { body } = makeSheet('ansicht');
      const views = el('div', { class: 'rah-views' });
      for (const p of CAMERA_PRESETS) {
        const b = el('button', { class: 'rah-view', type: 'button', 'data-preset': p.id, title: p.desc }, [el('b', { text: p.label }), el('small', { text: p.desc })]);
        b.addEventListener('click', () => { goToPreset(p.id); if (isPhone()) closeSheet(); });
        views.append(b);
      }
      body.append(el('div', { class: 'rah-sec' }, [el('h3', { class: 'rah-sec-h', text: 'Blickwinkel' }), views]));
      ui.tkPresets = el('div', { class: 'rah-sec' }, [el('h3', { class: 'rah-sec-h', text: 'Technik-Ansichten' })]);
      ui.tkPresetGrid = el('div', { class: 'rah-views' });
      ui.tkPresets.append(ui.tkPresetGrid);
      ui.tkPresets.hidden = true;
      body.append(ui.tkPresets);
      ui.caseSwitch = el('button', { class: 'rah-switch', type: 'button', role: 'switch', id: 'case-toggle', 'aria-checked': 'false' }, [el('span', {}, ['Gehäuse ausblenden', el('small', { text: 'zeigt das innere Pfeifenwerk (gut mit „Pfeifenwerk“)' })])]);
      ui.caseSwitch.addEventListener('click', () => setCaseHidden(!isCaseHidden()));
      body.append(el('div', { class: 'rah-sec' }, [ui.caseSwitch]));
    }

    // ---- Technik
    {
      const { sheet, body } = makeSheet('technik');
      ui.tkSwitch = el('button', { class: 'rah-switch', type: 'button', role: 'switch', id: 'technik-toggle', 'aria-checked': 'false' }, [el('span', {}, ['Technik-Modus', el('small', { html: 'Wind, Elektrik und Mechanik sichtbar machen<span class="rah-kbd-only"> · F8</span>' })])]);
      ui.tkSwitch.addEventListener('click', () => toggleTechnik());
      body.append(el('div', { class: 'rah-sec' }, [ui.tkSwitch]));
      ui.tkOffNote = el('p', { class: 'rah-note', text: 'Gehäuse, Pfeifen und Spieltisch werden durchscheinend; farbig erscheinen Wind (blau), Elektrik (gelb) und Mechanik (rot). Ausschalten stellt alles wieder her.' });
      body.append(ui.tkOffNote);
      ui.tkBody = el('div', { class: 'rah-sec', id: 'rah-tk-body' });
      ui.tkBody.hidden = true;
      body.append(ui.tkBody);
      sheet.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || !tk.on) return;
        const k = e.key;
        const t = e.target;
        const stop = () => { e.preventDefault(); e.stopPropagation(); };
        const onStation = !!(t && t.hasAttribute && t.hasAttribute('data-station'));
        if (k === ',' || k === '.') { stop(); tourStep(k === '.' ? 1 : -1, onStation); return; }
        if ((k === 'ArrowDown' || k === 'ArrowUp') && onStation) {
          stop();
          const list = (ui.tkStationBtns || []).filter(Boolean);
          const i = list.indexOf(t);
          const j = Math.max(0, Math.min(list.length - 1, i + (k === 'ArrowDown' ? 1 : -1)));
          if (list[j]) list[j].focus();
        }
      });
    }

    // ---- Hilfe
    {
      const { body } = makeSheet('hilfe');
      body.classList.add('rah-help-body');
      body.innerHTML = helpHtml();
    }

    // ---- dock: legend, "Mehr" panel, Spielleiste, on-screen keyboard
    ui.dock = el('div', { class: 'rah-dock' });
    {
      const ok = smallBtn('Verstanden', 'Hinweis ausblenden', () => { ui.legend.hidden = true; store.set(LEGEND_STORAGE_KEY, '1'); syncLayout(); });
      ui.legend = el('div', { class: 'rah-legend rah-glass rah-kbd-only', role: 'note' }, [el('p', {
        html: `Computertastatur: ${K('A S D F G H J K L')} weiße Tasten, ${K('W E T Z U O P')} schwarze, ${K('Y')} / ${K('X')} Oktave, ${K('F1')}–${K('F5')} Manual, ${K('Leertaste')} Pause, ${K('1')}–${K('0')} Generalkolben, ${K('Entf')} alles ab.`,
      }), ok]);
      ui.legend.hidden = true;
    }
    // seekable progress bar (role=slider) with section ticks
    {
      ui.seekFill = el('span', { class: 'rah-seek-fill' });
      ui.seekThumb = el('span', { class: 'rah-seek-thumb' });
      ui.seekTicks = el('span', { class: 'rah-seek-ticks' });
      ui.seekTip = el('span', { class: 'rah-seek-tip', 'aria-hidden': 'true' });
      ui.seekTip.hidden = true;
      ui.seek = el('div', { class: 'rah-seek', role: 'slider', tabindex: '0', 'aria-label': 'Position im Stück', 'aria-valuemin': '0', 'aria-valuemax': '0', 'aria-valuenow': '0', title: 'Klicken oder ziehen springt an diese Stelle' },
        [el('span', { class: 'rah-seek-track' }, [ui.seekFill]), ui.seekTicks, ui.seekThumb, ui.seekTip]);
      let seekPtr = null;
      ui.seek.addEventListener('pointerdown', (e) => {
        if (!demo.isPlaying() || (e.pointerType === 'mouse' && e.button !== 0)) return;
        if (e.preventDefault) e.preventDefault();
        seekPtr = e.pointerId;
        try { ui.seek.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        ui.seek.classList.add('rah-drag');
        audio.unlock();
        beginScrub();
        const t = timeAtX(e.clientX);
        previewScrub(t); showSeekTip(e.clientX, t);
      });
      ui.seek.addEventListener('pointermove', (e) => {
        if (!demo.isPlaying()) return;
        const t = timeAtX(e.clientX);
        if (seekPtr === e.pointerId) previewScrub(t);
        if (seekPtr === e.pointerId || e.pointerType === 'mouse' || e.pointerType === 'pen') showSeekTip(e.clientX, t);
      });
      const seekEnd = (e) => {
        if (seekPtr !== e.pointerId) return;
        seekPtr = null;
        ui.seek.classList.remove('rah-drag');
        if (e.type === 'pointerup' && Number.isFinite(e.clientX)) previewScrub(timeAtX(e.clientX));
        endScrub(true);
        if (e.pointerType === 'touch' || e.type !== 'pointerup') ui.seekTip.hidden = true;
      };
      ui.seek.addEventListener('pointerup', seekEnd);
      ui.seek.addEventListener('pointercancel', seekEnd);
      ui.seek.addEventListener('lostpointercapture', seekEnd);
      ui.seek.addEventListener('pointerleave', () => { if (seekPtr === null) ui.seekTip.hidden = true; });
      ui.seek.addEventListener('keydown', (e) => {
        if (!demo.isPlaying() || e.ctrlKey || e.metaKey || e.altKey) return;
        const dur = demo.duration || 0;
        const cur = scrub ? scrub.t : demo.time();
        let t = null;
        switch (e.key) {
          case 'ArrowLeft': case 'ArrowDown': t = cur - SEEK_STEP; break;
          case 'ArrowRight': case 'ArrowUp': t = cur + SEEK_STEP; break;
          case 'PageDown': t = cur - SEEK_PAGE; break;
          case 'PageUp': t = cur + SEEK_PAGE; break;
          case 'Home': t = 0; break;
          case 'End': t = dur; break;
          default: return;
        }
        e.preventDefault(); e.stopPropagation();
        beginScrub();
        previewScrub(t);
        clearTimeout(scrubTimer);
        scrubTimer = setTimeout(() => endScrub(true), 600); // keyup commits earlier
      });
      ui.seek.addEventListener('keyup', (e) => {
        if (!scrub || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key)) return;
        e.stopPropagation();
        endScrub(true);
      });
      ui.seek.addEventListener('blur', () => { if (scrub && seekPtr === null) endScrub(true); });
    }
    // Spielleiste: ▶ / ⏸, title, ■, manual, Tastatur, Zum Spieltisch, Mehr, minimise + seek row
    {
      const labelled = (cls, ico, label, title, fn) => {
        const b = el('button', { class: `rah-btn ${cls}`, type: 'button', title, 'aria-label': label }, [icon(ico), el('span', { class: 'rah-lbl', 'aria-hidden': 'true', text: label })]);
        b.addEventListener('click', fn);
        return b;
      };
      ui.slPP = el('button', { class: 'rah-btn rah-sl-pp', type: 'button', 'aria-label': 'Abspielen' }, [icon('play')]);
      ui.slPP.addEventListener('click', () => togglePlay());
      ui.slStop = el('button', { class: 'rah-btn rah-icon rah-sl-stop', type: 'button', 'aria-label': 'Stopp', title: 'Wiedergabe beenden (Esc)' }, [icon('stop')]);
      ui.slStop.addEventListener('click', () => demo.stop());
      ui.slStop.hidden = true;
      ui.slTitle = el('b');
      ui.slSub = el('small');
      ui.slManualBtns = manualButtons('');
      const seg = el('div', { class: 'rah-seg rah-sl-man', role: 'group', 'aria-label': 'Manual für Tastatur, Bildschirm-Tastatur und MIDI-Kanal 1' }, ui.slManualBtns);
      ui.slKb = labelled('rah-sl-kb', 'keys', 'Tastatur', 'Bildschirm-Tastatur ein / aus', () => { audio.unlock(); setKeyboardVisible(!bar.osk); });
      ui.slKb.setAttribute('aria-pressed', 'false');
      ui.slCon = labelled('rah-sl-con', 'console', 'Zum Spieltisch', 'Zum Spieltisch', () => { dismissStart(); toggleConsoleView(); });
      ui.slCon.setAttribute('aria-pressed', 'false');
      ui.slMore = labelled('rah-sl-more', 'more', 'Mehr', 'Oktave, Klänge, Schweller, MIDI, eigene Datei, Lautstärke, Interpretation', () => setMoreOpen(!bar.more));
      ui.slMore.setAttribute('aria-expanded', 'false');
      ui.slMore.setAttribute('aria-controls', 'rah-more');
      ui.slMin = el('button', { class: 'rah-btn rah-icon rah-sl-min', type: 'button', 'aria-label': 'Spielleiste klein machen', title: 'Spielleiste klein machen (Tastatur wird mit ausgeblendet)' }, [icon('chev')]);
      ui.slMin.addEventListener('click', () => setBarMinimised(true));
      ui.slTime = el('span', { class: 'rah-sl-time', 'aria-hidden': 'true' });
      ui.slSeekRow = el('div', { class: 'rah-sl-seekrow' }, [ui.seek, ui.slTime]);
      ui.slSeekRow.hidden = true;
      ui.sl = el('div', { class: 'rah-sl rah-glass', role: 'region', 'aria-label': 'Spielleiste' }, [el('div', { class: 'rah-sl-grid' }, [
        ui.slPP, el('div', { class: 'rah-sl-title' }, [ui.slTitle, ui.slSub]), ui.slStop, seg, ui.slKb, ui.slCon, ui.slMore, ui.slMin, ui.slSeekRow,
      ])]);
      ui.pill = el('button', { class: 'rah-sl-pill rah-glass', type: 'button', title: 'Spielleiste und Tastatur wieder zeigen', 'aria-label': 'Spielleiste zeigen' }, [el('span', { class: 'rah-pill-ico', 'aria-hidden': 'true' }, [icon('keys')]), 'Spielleiste']);
      ui.pill.addEventListener('click', () => setBarMinimised(false));
      ui.pill.hidden = true;
    }
    // "Mehr": Spielen (octave, quick registrations, swell, MIDI keyboard) | Hören (piece, file, sound, interpretation)
    {
      ui.pbSwell = el('input', { type: 'range', min: '0', max: '100', step: '1', value: '70' });
      ui.pbSwell.addEventListener('input', () => setSwell(SWELL_BOX_OF_MANUAL[activeManual], ui.pbSwell.value / 100));
      ui.pbSwellOut = el('output', { text: '70 %' });
      ui.pbSwellLbl = el('span', { text: 'Schweller' });
      const sw = el('label', { class: 'rah-pb-swell' }, [ui.pbSwellLbl, ui.pbSwell, ui.pbSwellOut]);
      const playCol = el('section', { class: 'rah-more-col', 'aria-label': 'Spielen' }, [
        el('h3', { class: 'rah-sec-h', text: 'Spielen' }),
        el('div', { class: 'rah-row' }, [octaveGroup(), sw]),
        el('div', { class: 'rah-quick', role: 'group', 'aria-label': 'Fertige Registrierungen' }, quickRow('rah-btn')),
        el('div', { class: 'rah-row' }, [midiButton('rah-btn')]),
      ]);
      // piece choice + own MIDI file
      ui.pieceBtns = [];
      const pieceBtn = (which, text, title) => {
        const b = el('button', { class: 'rah-btn rah-chip', type: 'button', 'data-piece': which, 'aria-pressed': 'false', text, title });
        b.addEventListener('click', () => { audio.unlock(); dismissStart(); selectPiece(which); });
        ui.pieceBtns.push(b);
        return b;
      };
      const load = smallBtn('Eigene MIDI-Datei laden…', 'MIDI-Datei (.mid / .midi) vom Gerät wählen', () => ui.fileInput?.click(), 'rah-btn rah-chip');
      const slider = (label, value, onInput) => {
        const input = el('input', { type: 'range', min: '0', max: '100', step: '1', value: String(Math.round(value * 100)), 'aria-label': label });
        const out = el('output', { text: `${Math.round(value * 100)} %` });
        input.addEventListener('input', () => { onInput(input.value / 100); out.textContent = `${input.value} %`; });
        return el('label', { class: 'rah-slider' }, [el('span', { text: label }), input, out]);
      };
      // interpretation of the built-in pieces (persisted)
      ui.perf = {};
      const rows = PERFORMANCE_CONTROLS.map((c) => {
        const input = el('input', { type: 'range', id: `rah-perf-${c.id}`, min: String(c.min), max: String(c.max), step: String(c.step), value: '100', title: c.title, 'aria-label': c.label });
        const out = el('output', { 'aria-hidden': 'true', text: '100 %' });
        input.addEventListener('input', () => { showPerformanceValue(c.id, +input.value); schedulePerformanceOptions({ [c.id]: +input.value / 100 }); });
        input.addEventListener('change', () => { clearTimeout(recompileTimer); setPerformanceOptions({ [c.id]: +input.value / 100 }); });
        ui.perf[c.id] = input; ui.perf[`${c.id}Out`] = out;
        return el('label', { class: 'rah-slider', title: c.title }, [el('span', {}, [c.label, c.lo ? el('small', { text: ` (${c.lo} – ${c.hi})` }) : null]), input, out]);
      });
      const reset = smallBtn('Zurücksetzen', 'Tempo, Freiheit und Artikulation auf 100 %', () => { clearTimeout(recompileTimer); setPerformanceOptions({ ...DEFAULT_OPTIONS }); });
      // Spielweise: measured timing (after a recording) or the previous hand-written reading
      const interps = DEMO_PIECES[0].interpretations || [];
      ui.perf.interpBtns = interps.map(({ id, label }) => {
        const b = el('button', { type: 'button', 'data-interp': id, 'aria-pressed': perfOpts.interpretation === id ? 'true' : 'false', text: label, title: label });
        b.addEventListener('click', () => { clearTimeout(recompileTimer); setPerformanceOptions({ interpretation: id }); });
        return b;
      });
      const style = interps.length > 1 ? el('div', { class: 'rah-row', title: 'Gemessen: Zeitgestaltung der Toccata nach einer Aufnahme; Bisherige: die frühere, von Hand geschriebene Interpretation' }, [
        el('span', { text: 'Spielweise' }), el('div', { class: 'rah-seg', role: 'group', 'aria-label': 'Spielweise' }, ui.perf.interpBtns)]) : null;
      ui.interp = el('div', { class: 'rah-interp', id: 'rah-interp', role: 'group', 'aria-label': 'Interpretation' }, [style, ...rows, reset]);
      ui.interp.hidden = true;
      ui.interp.addEventListener('keydown', (e) => { if (e.key !== 'Escape' && !e.ctrlKey && !e.metaKey && !e.altKey) e.stopPropagation(); });
      ui.interpBtn = el('button', { class: 'rah-disclose', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'rah-interp', text: 'Interpretation (Toccata)' });
      ui.interpBtn.addEventListener('click', () => {
        const open = ui.interp.hidden;
        ui.interp.hidden = !open;
        ui.interpBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        syncLayout();
      });
      const listenCol = el('section', { class: 'rah-more-col', 'aria-label': 'Hören' }, [
        el('h3', { class: 'rah-sec-h', text: 'Hören' }),
        el('div', { class: 'rah-pieces', role: 'group', 'aria-label': 'Stück für ▶' }, [pieceBtn('builtin', shortTitle(DEMO_PIECES[0].title), DEMO_PIECES[0].title), pieceBtn('midi', 'MIDI-Datei', 'Geladene MIDI-Datei'), load]),
        slider('Lautstärke', audio.getVolume(), (v) => audio.setVolume(v)),
        slider('Hall', audio.getReverb(), (v) => audio.setReverb(v)),
        el('div', {}, [ui.interpBtn, ui.interp]),
      ]);
      ui.more = el('div', { class: 'rah-more rah-glass', id: 'rah-more', role: 'group', 'aria-label': 'Spielen & Hören: mehr' }, [playCol, listenCol]);
      ui.more.hidden = true;
      syncPlaySwell();
      syncPerformanceControls();
    }
    {
      // on-screen keyboard: mini-map (scroll handle) + keys (drag on keys = glissando)
      ui.oskWin = el('span', { class: 'rah-osk-win' });
      ui.oskMap = el('div', { class: 'rah-osk-map', role: 'scrollbar', 'aria-label': 'Ausschnitt der Bildschirm-Tastatur verschieben', 'aria-orientation': 'horizontal', tabindex: '0' }, [ui.oskWin]);
      ui.oskInner = el('div', { class: 'rah-osk-inner' });
      ui.oskKeys = el('div', { class: 'rah-osk-keys' }, [ui.oskInner]);
      ui.osk = el('div', { class: 'rah-osk rah-glass', role: 'group', 'aria-label': 'Bildschirm-Tastatur' }, [ui.oskMap, ui.oskKeys]);
      ui.osk.hidden = true;
      ui.oskKeys.addEventListener('pointerdown', oskDown);
      ui.oskKeys.addEventListener('pointermove', oskMove);
      ui.oskKeys.addEventListener('pointerup', oskUp);
      ui.oskKeys.addEventListener('pointercancel', oskUp);
      ui.oskKeys.addEventListener('lostpointercapture', oskUp);
      ui.oskKeys.addEventListener('contextmenu', (e) => e.preventDefault());
      ui.oskKeys.addEventListener('wheel', (e) => { e.preventDefault(); ui.oskKeys.scrollLeft += (e.deltaX || e.deltaY || 0); syncOskMap(); }, { passive: false });
      ui.oskKeys.addEventListener('scroll', syncOskMap);
      let mapPtr = null;
      const mapTo = (e) => {
        const r = ui.oskMap.getBoundingClientRect ? ui.oskMap.getBoundingClientRect() : { left: 0, width: 0 };
        if (!r.width) return;
        const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
        const keys = ui.oskKeys;
        keys.scrollLeft = Math.max(0, f * (keys.scrollWidth || 0) - (keys.clientWidth || 0) / 2);
        syncOskMap();
      };
      ui.oskMap.addEventListener('pointerdown', (e) => { mapPtr = e.pointerId; try { ui.oskMap.setPointerCapture(e.pointerId); } catch { /* ignore */ } mapTo(e); if (e.preventDefault) e.preventDefault(); });
      ui.oskMap.addEventListener('pointermove', (e) => { if (mapPtr === e.pointerId) mapTo(e); });
      const mapEnd = (e) => { if (mapPtr === e.pointerId) mapPtr = null; };
      ui.oskMap.addEventListener('pointerup', mapEnd);
      ui.oskMap.addEventListener('pointercancel', mapEnd);
      ui.oskMap.addEventListener('keydown', (e) => {
        const step = keyWidthPx() * 7;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); ui.oskKeys.scrollLeft += e.key === 'ArrowRight' ? step : -step; syncOskMap(); }
      });
    }
    ui.dock.append(ui.legend, ui.more, ui.sl, ui.osk);
    if (typeof ResizeObserver === 'function') { try { new ResizeObserver(() => { syncLayout(); syncOskMap(); }).observe(ui.dock); } catch { /* ignore */ } }

    // ---- start card (first run only): one button unlocks audio
    {
      const go = smallBtn('Orgel starten', 'Klang einschalten und loslegen', () => { audio.unlock(); dismissStart(); }, 'rah-btn rah-big rah-primary');
      ui.start = el('div', { class: 'rah-start rah-glass', role: 'dialog', 'aria-label': 'Orgel starten' }, [
        el('h2', { text: 'Die Orgel der Royal Albert Hall' }),
        el('p', { text: 'Tasten anklicken oder antippen – oder ▶ für Bachs Toccata.' }),
        go,
      ]);
      ui.start.hidden = started;
    }

    // hidden file input
    const fileInput = el('input', { type: 'file', accept: '.mid,.midi,audio/midi,audio/x-midi', class: 'rah-sr', tabindex: '-1', 'aria-hidden': 'true' });
    fileInput.addEventListener('change', () => {
      const f = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      playMidiFile(f);
    });
    ui.fileInput = fileInput;

    // drag & drop of a MIDI file anywhere on the page
    ui.drop = el('div', { class: 'rah-drop', 'aria-hidden': 'true' }, [el('div', { class: 'rah-drop-box' }, [el('b', { text: 'MIDI-Datei hier ablegen' }), el('span', { text: 'Sie wird auf der Orgel gespielt und bleibt auf deinem Gerät.' })])]);
    ui.drop.hidden = true;
    let dragDepth = 0;
    const hasFiles = (e) => { const ty = e.dataTransfer && e.dataTransfer.types; return !!ty && [...ty].includes('Files'); };
    window.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth++; ui.drop.hidden = false; });
    window.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; ui.drop.hidden = false; });
    window.addEventListener('dragleave', (e) => { if (!hasFiles(e)) return; dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) ui.drop.hidden = true; });
    window.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth = 0; ui.drop.hidden = true;
      playMidiFile(e.dataTransfer.files && e.dataTransfer.files[0]);
    });

    ui.toast = el('div', { class: 'rah-toast rah-glass rah-gone', role: 'status', 'aria-live': 'polite' });
    ui.tip = el('div', { class: 'rah-tip', role: 'tooltip' });
    ui.tip.hidden = true;

    for (const id of SHEETS) root.append(ui.sheets.get(id));
    root.append(ui.dock, ui.pill, ui.appbar, ui.tip, ui.toast, ui.start, fileInput, ui.drop);
    host.append(root);

    window.addEventListener?.('resize', () => { syncLayout(); tk.labelsDirty = true; });
    syncTechnikUI();
    syncMidi();
    syncPlayer(false, null);
    syncSeat();
    syncBar();
    const st = audio.state();
    if (st === 'unavailable') status('Kein Klang – Web Audio ist in diesem Browser nicht verfügbar', { error: true, ms: 6000 });
  }

  /** Technik sheet content, Ansicht presets and 3D markers from the technik api (null -> note only) */
  function buildTechnikContent(api) {
    if (!ui.tkBody) return;
    const body = ui.tkBody;
    clearNode(body);
    ui.tkChecks = []; ui.tkStationBtns = [];
    if (!api) body.append(el('p', { class: 'rah-note', text: 'Das Technik-Modell ist nicht geladen – nur die Durchsicht durch Gehäuse und Pfeifen ist aktiv.' }));
    if (api) {
      const legend = el('fieldset', { class: 'rah-tk-legend' }, [el('legend', { text: 'Systeme' })]);
      for (const s of tk.systems) {
        const cb = el('input', { type: 'checkbox', 'data-system': s.id, 'aria-label': `${s.label} anzeigen` });
        cb.checked = true;
        cb.addEventListener('change', () => setSystemVisible(s.id, cb.checked));
        ui.tkChecks.push(cb);
        legend.append(el('label', { class: 'rah-tk-sys', style: `--sys:${s.color}` }, [cb, el('span', { class: 'rah-tk-sw', 'aria-hidden': 'true' }), el('span', { text: s.label })]));
      }
      body.append(legend);
    }
    if (tk.stations.length) {
      const prev = el('button', { class: 'rah-btn', type: 'button', text: '‹ Zurück', title: 'Vorige Station (,)', 'data-tour': 'prev' });
      const next = el('button', { class: 'rah-btn', type: 'button', text: 'Weiter ›', title: 'Nächste Station (.)', 'data-tour': 'next' });
      prev.addEventListener('click', () => tourStep(-1));
      next.addEventListener('click', () => tourStep(1));
      ui.tkCounter = el('output', { text: `– / ${tk.stations.length}`, 'aria-live': 'off' });
      body.append(el('div', { class: 'rah-tk-tour', role: 'group', 'aria-label': 'Tour durch die Stationen' }, [prev, ui.tkCounter, next]));
      ui.tkDetailSys = el('small', { text: 'Tour' });
      ui.tkDetailTitle = el('b', { text: 'Station wählen' });
      ui.tkDetailText = el('p', { text: 'Eine Station antippen oder mit „Weiter ›“ die Tour beginnen.' });
      ui.tkDetail = el('div', { class: 'rah-tk-detail', role: 'status', 'aria-live': 'polite' }, [ui.tkDetailSys, ui.tkDetailTitle, ui.tkDetailText]);
      body.append(ui.tkDetail);
      const list = el('div', { class: 'rah-tk-list' });
      const groups = [...tk.systems, ...[...new Set(tk.stations.map((s) => s.system))].filter((id) => !sysOf(id)).map((id) => ({ id, label: id || 'Weitere', color: '#d9a441' }))];
      for (const s of groups) {
        const sts = tk.stations.filter((st) => st.system === s.id);
        if (!sts.length) continue;
        const gid = `rah-tk-g-${String(s.id).replace(/[^a-z0-9]/gi, '')}`;
        const ul = el('ul', { 'aria-labelledby': gid });
        for (const st of sts) {
          const idx = tk.stations.indexOf(st);
          const b = el('button', { class: 'rah-tk-st', type: 'button', 'data-station': st.id, 'data-system': st.system, style: `--sys:${s.color}`, title: st.text ? `${st.title}\n${st.text}` : st.title, text: st.title });
          b.addEventListener('click', () => selectStation(idx));
          ui.tkStationBtns[idx] = b;
          ul.append(el('li', {}, [b]));
        }
        list.append(el('div', { class: 'rah-group-h', id: gid, style: `--sys:${s.color}`, text: s.label }), ul);
      }
      body.append(list);
    } else if (api) body.append(el('p', { class: 'rah-note', text: 'Das Technik-Modell liefert keine Stationen.' }));
    if (api) body.append(factsSection(api.facts));
    // Ansicht: technik views
    if (ui.tkPresetGrid) {
      clearNode(ui.tkPresetGrid);
      for (const p of tk.presets) {
        const b = el('button', { class: 'rah-view', type: 'button', 'data-preset': p.id, title: p.desc, style: p.color ? `--sys:${p.color}` : undefined }, [el('b', { text: p.label }), el('small', { text: p.desc })]);
        b.addEventListener('click', () => {
          const i = p.station ? tk.stations.findIndex((s) => s.id === p.station) : -1;
          if (i >= 0) selectStation(i); else goToPreset(p.id);
          if (isPhone()) closeSheet();
        });
        ui.tkPresetGrid.append(b);
      }
    }
    // 3D markers: dots, the current / hovered one with its name
    if (ui.tkLabels) {
      clearNode(ui.tkLabels);
      tk.labels = [];
      tk.stations.forEach((st, idx) => {
        if (!st.position) return;
        const s = sysOf(st.system);
        const b = el('button', { class: 'rah-tk-label', type: 'button', tabindex: '-1', 'aria-hidden': 'true', style: `--sys:${s ? s.color : '#d9a441'}`, title: st.title }, [el('span', { class: 'rah-tk-lt', text: st.title })]);
        b.hidden = true;
        b.addEventListener('click', () => selectStation(idx));
        ui.tkLabels.append(b);
        tk.labels.push({ st, el: b, off: false });
      });
      tk.labelsDirty = true;
    }
    syncTechnikUI();
  }
  function factsSection(facts) {
    const strs = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()) : []);
    const f = facts && typeof facts === 'object' ? facts : {};
    const sourced = strs(f.sourced), assumed = strs(f.assumed), sources = strs(f.sources);
    const det = el('details', { class: 'rah-fold rah-tk-facts' }, [el('summary', { text: 'Quellen & Annahmen' })]);
    if (!sourced.length && !assumed.length && !sources.length) { det.append(el('p', { class: 'rah-note', text: 'Das Technik-Modell macht keine Angaben zu Quellen – alles Gezeigte ist als Annahme zu verstehen.' })); return det; }
    const list = (items) => el('ul', {}, items.map((t) => el('li', { text: t })));
    det.append(el('h4', { text: 'Belegt (mit Quelle)' }), sourced.length ? list(sourced) : el('p', { class: 'rah-note', text: 'keine Angaben' }));
    det.append(el('h4', { text: 'Angenommen (plausibel, nicht belegt)' }), assumed.length ? list(assumed) : el('p', { class: 'rah-note', text: 'keine Angaben' }));
    if (sources.length) {
      det.append(el('h4', { text: 'Quellen' }), el('ul', {}, sources.map((u) => el('li', {}, [/^https?:\/\//i.test(u) ? el('a', { href: u, target: '_blank', rel: 'noopener noreferrer', text: u }) : u]))));
    }
    return det;
  }

  try { buildUI(); } catch (err) { console.warn('[Orgel] UI konnte nicht aufgebaut werden:', err); }

  // initial state (emitted so console, pipes and panel follow)
  for (const id of SWELL_IDS) bus.emit('swell', { id, value: swell.get(id) });
  applySnapshot(DEFAULT_REGISTRATION);
  countersDirty = true;

  // portrait screens: frame the whole organ above the bottom tab bar right away (no flight)
  if (THREE && isPortrait()) {
    try {
      const p = CAMERA_PRESETS.find((x) => x.id === 'totale');
      const ins = viewInsets();
      const v = framedView(p, { fov: camera.fov, width: vw(), height: vh(), top: ins.top, bottom: ins.bottom, maxDistance: Math.min(controls.maxDistance || 70, FIT_MAX_DISTANCE) });
      camera.position.set(...v.pos);
      controls.target.set(...v.target);
      if (typeof controls.update === 'function') controls.update();
    } catch { /* ignore */ }
  }

  return {
    audio, book, demo, combos, tracker,
    setStop, toggleStop, setCoupler, toggleCoupler, setTremulant, toggleTremulant, setSwell, pressPiston,
    setActiveManual, getActiveManual: () => activeManual, setOctave, getOctave: () => octave,
    tutti, allOff, quickRegistration, snapshot, applySnapshot, batch,
    stops: () => STOP_IDS.filter((id) => reg.stops.has(id)),
    couplers: () => COUPLERS.map((c) => c.id).filter((id) => reg.couplers.has(id)),
    tremulants: () => TREMULANT_IDS.filter((id) => reg.tremulants.has(id)),
    swell: (id) => swell.get(id),
    goToPreset, flyTo, playView,
    isFlying: () => !!camAnim,
    /** frame loop: true while something animates continuously (camera flight, running playback, Technik animation) */
    isAnimating: () => !!camAnim || (demo.isPlaying() && !demo.isPaused()) || technikAnimating(),
    setTechnik, toggleTechnik, isTechnik: () => tk.on,
    technik: {
      stations: () => tk.stations, systems: () => tk.systems, presets: () => tk.presets, current: () => tk.index,
      select: (i) => selectStation(i), tour: (dir) => tourStep(dir), setSystemVisible, ghost: () => tk.ghost,
      updateLabels: updateTechnikLabels,
    },
    setCaseHidden, isCaseHidden,
    openSheet, closeSheet, toggleSheet, currentSheet: () => currentSheet,
    // Spielleiste: one place for playing and listening (no modes)
    setConsoleView, toggleConsoleView, isConsoleView: () => !!seat,
    setKeyboardVisible, isKeyboardVisible: () => bar.osk && !bar.min,
    setBarMinimised, isBarMinimised: () => bar.min, setMoreOpen, isMoreOpen: () => bar.more,
    togglePlay, playSelected, selectPiece, selectedPiece: () => selectedPiece,
    playBuiltIn, playMidiBytes, playMidiFile,
    pause: () => demo.pause(), resume: () => demo.resume(), togglePause, seekTo,
    connectMidi, midiStatus,
    allNotesOff() { demo.stop(); panic(); audio.allNotesOff(); tracker.releaseAll(); },
  };
}

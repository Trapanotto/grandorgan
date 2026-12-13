import {
  createElement,
  Landmark,
  Focus,
  ChevronUp,
  Undo2,
  MapPin,
  PanelsTopLeft,
  Hand,
  Piano,
  Armchair,
  Footprints,
  PersonStanding,
  Wind,
  Volume2,
  VolumeX,
  Settings2,
  CircleQuestionMark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Maximize,
  RotateCcw,
  SlidersVertical,
  Keyboard,
  Layers,
  AudioLines,
  OctagonX,
  X,
  Check,
  Cable,
  Play,
  Pause,
  Square,
  BookOpen,
  type IconNode,
} from 'lucide'
import { t, lang, presetsText, type Phrase } from './text.ts'
import { boxes, divisions, manuals, stops, stopTitle, type Manual } from '../instrument/spec.ts'
import { transfers, octaves, type Registration } from '../instrument/action.ts'
import type { Mix } from '../sound/engine.ts'
import { interior, atDesk, type View } from '../view/positions.ts'
import { works, chapterAt } from '../instrument/concert.ts'
import { destinations, matchesStop } from './navigation.ts'
import { acoustics } from '../sound/room.ts'

const icon = (node: IconNode) => createElement(node, { 'aria-hidden': 'true', 'stroke-width': 1.7 }).outerHTML
const btn = (id: string, content: string, title = '', active = false, style = '') =>
  `<button class="${style} ${active ? 'active' : ''}" data-act="${id}" ${/^(stop:|link:|trem:|manual:|performer|focus)/.test(id) ? 'aria-pressed="' + active + '"' : ''} ${title ? 'aria-label="' + title + '" title="' + title + '"' : ''}>${content}</button>`
const tool = (id: string, node: IconNode, title: Phrase, active = false) =>
  btn(id, icon(node), t(title), active, 'icon')
const range = (key: string, value: number, label: string, min = 0, max = 100, unit = '%') =>
  `<label class="range">${label}<output>${value}${unit}</output>
    <input aria-label="${label}" type="range" min="${min}" max="${max}" step="${key === 'decay' ? 0.1 : 1}" value="${value}" data-range="${key}" data-unit="${unit}"></label>`
export type Panel = 'views' | 'preset' | 'stops' | 'couplers' | 'swell' | 'sound' | 'help'
export interface State {
  view: View
  backTo?: { view: View; fromList: boolean; scroll: number }
  focus: boolean
  canUndo: boolean
  inConcert: boolean
  panel?: Panel
  manual: Manual
  labels: boolean
  octave: number
  mix: Mix
  preset: number
  automatic: boolean
  piece: number
  animate: boolean
  filter: string
  query: string
  reg: Registration
  slot: number
  following: boolean
  metric: boolean
  rank: number
  source: number
}
export function header(s: State) {
  return `<div class="identity"><img src="./organ.svg" alt=""><div>Grand Organ<small>Royal Albert Hall</small></div></div>
    <nav>${(
      [
        ['hall', Landmark],
        ['console', Piano],
        ['inside', Wind],
      ] as const
    )
      .map(([key, node]) =>
        btn(
          key,
          icon(node) + t(key),
          '',
          key === 'hall'
            ? !atDesk(s.view) && !interior(s.view)
            : key === 'console'
              ? atDesk(s.view)
              : interior(s.view),
        ),
      )
      .join('')}</nav>
    <div class="tools">${btn('focus', icon(Focus) + '<span>' + t('focus') + '</span>', t('focus') + ' · M', false, 'focus-toggle')}<i></i>${tool('mute', s.mix.volume ? Volume2 : VolumeX, 'mute')}
      <input type="range" min="0" max="100" value="${Math.round(s.mix.volume * 100)}" aria-label="${t('volume')}" data-range="volume">
      <i></i>${tool('sound', Settings2, 'sound', s.panel === 'sound')}${btn('lang', lang ? 'DE' : 'EN', t('language'))}${tool('help', CircleQuestionMark, 'help', s.panel === 'help')}</div>`
}
export function cameras(s: State) {
  const walk = s.view === 'walk' || s.view === 'passage'
  const cycle = !walk && s.view !== 'inside'
  const place = `<button class="places" data-act="views" title="${t('views')} · V" aria-label="${t('views')} · ${t(s.view)}" aria-expanded="${s.panel === 'views'}">${walk ? icon(MapPin) : '<span>' + t(s.view) + '</span>'}${icon(ChevronUp)}</button>`
  const arrows = `<div class="steps" title="${t('walkHelp')}">${['Left', 'Up', 'Down', 'Right'].map((key, i) => '<button data-step="Arrow' + key + '">' + ['←', '↑', '↓', '→'][i] + '</button>').join('')}</div>`
  return `<div class="camera glass">${cycle ? tool('prev', ChevronLeft, 'prev') : ''}${place}${walk ? arrows : ''}${cycle ? tool('next', ChevronRight, 'next') : ''}</div>
    <div class="glass" id="transport"></div>
    <div class="glass utilities">${s.focus ? btn('focus', icon(PanelsTopLeft) + '<span>' + t('moreControls') + '</span>', t('moreControls') + ' · M', true, 'show-controls') : ''}${s.focus ? '' : interior(s.view) ? '' : (s.view === 'bench' ? tool('stand', PersonStanding, 'stand', true) : tool('sit', Armchair, 'sit')) + tool('walk', Footprints, 'walk', s.view === 'walk') + '<i></i>'}${tool('farther', Minus, 'farther')}${tool('closer', Plus, 'closer')}<i></i>${tool('reset', RotateCcw, 'reset')}${tool('full', Maximize, 'full')}</div>`
}
export function clock(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
}
export function transport(piece: number, position?: number, playing = false, animate = false) {
  const work = works[piece]
  const duration = work.score.at(-1)!.at
  const name = (w: typeof work) => w.composer + ' · ' + w.title[lang] + ' ' + w.opus
  if (position === undefined)
    return (
      btn(
        'demo',
        icon(Play) + work.title[lang] + ' <small>' + work.opus + '</small>',
        piece === 0 ? t('bach') : name(work),
      ) +
      `<label title="${t('chooseWork')}" class="chapters repertoire">${icon(ChevronDown)}
      <select id="repertoire" aria-label="${t('chooseWork')}">${works.map((w, i) => `<option value="${i}" ${piece === i ? 'selected' : ''}>${name(w)}</option>`).join('')}</select></label>`
    )
  return `${playing ? tool('demo', Pause, 'pauseDemo') : tool('demo', Play, 'resumeDemo')}
    <label class="chapters"><select id="chapters" aria-label="${t('section')}">
      ${Object.keys(work.chapters)
        .map(
          (m) =>
            `<option value="${m}" ${chapterAt(work, position) === m ? 'selected' : ''}>${piece === 0 ? t(m as Phrase) : m}</option>`,
        )
        .join('')}
    </select>${icon(ChevronDown)}</label>
    <input id="seek" type="range" min="0" max="${duration}" step="0.1" value="${position}" aria-label="${t('seek')}">
    <time>${clock(position)} / ${clock(duration)}</time>
    ${tool('performer', Hand, 'performer', animate)}
    ${tool('endDemo', Square, 'stopDemo')}`
}
export function deck(s: State) {
  const { reg, panel } = s
  return `<div class="bank">
    ${btn('preset', icon(Layers) + `<span>${s.automatic ? works[s.piece].opus : s.preset >= 0 ? presetsText[s.preset][lang] : t('custom')}</span>` + icon(ChevronDown), t('preset'), panel === 'preset', 'preset')}
    <i></i>
    <span id="auto-control" ${s.inConcert && !s.automatic ? '' : 'hidden'}>${tool('automatic', BookOpen, 'automatic')}</span>
    <span id="undo-control" ${s.canUndo ? '' : 'hidden'}>${tool('undo', Undo2, 'undo')}</span>
    ${btn('stops', icon(SlidersVertical) + t('stops') + `<b>${reg.stops.length}</b>`, '', panel === 'stops')}
    ${btn('couplers', icon(Cable) + t('couplers') + `<b>${reg.links.length}</b>`, '', panel === 'couplers')}
    ${btn('swell', icon(AudioLines) + t('swell'), '', panel === 'swell')}
    <div class="reading">${icon(Wind)} ${t('wind')} <span id="pressure">100%</span><i></i>
      <span class="signal">${Array(9).fill('<em></em>').join('')}</span><span id="count">0</span> ${t('pipes')}</div>
    ${btn('panic', icon(OctagonX) + '<span>' + t('panic') + '</span>', t('panic'), false, 'panic')}
    </div>
    <div class="manuals">${manuals.map((m, i) => btn('manual:' + m, `<span>${['I', 'II', 'III', 'IV', 'P'][i]}</span> ${m}`, '', m === s.manual)).join('')}
    <div class="octave">${s.focus ? tool('panic', OctagonX, 'panic') : ''}${t('octave')} ${tool('down', ChevronLeft, 'minus')}<strong>C${s.octave}</strong>${tool('up', ChevronRight, 'plus')}<i></i>${tool('keys', Keyboard, 'keys', s.labels)}</div>
    </div>`
}
export function stopList(s: State) {
  const reg = s.reg
  const symbol = icon(Wind)
  return (
    divisions
      .map((d) => {
        const list = stops.filter(
          (st) => st.division === d && matchesStop(st, s.query, s.filter, s.manual, reg),
        )
        if (!list.length) return ''
        return `<h3>${d}</h3><div class="stopgrid">${list
          .map(
            (st) =>
              '<div class="stop-item">' +
              btn(
                'stop:' + st.number,
                `<small>${st.number}</small><span>${st.name}${st.source ? ' <sub>↗ ' + st.source + '</sub>' : ''}</span><strong>${st.pitch}</strong>`,
                stopTitle(st) + (st.source ? ' · ' + t('from') + ' ' + st.source : ''),
                reg.stops.includes(st.number),
              ) +
              (st.feet
                ? btn(
                    'inspect:' + st.number,
                    symbol,
                    t('inspect') + ' · ' + st.number + ' ' + stopTitle(st),
                    false,
                    'inspect',
                  )
                : '') +
              '</div>',
          )
          .join('')}</div>`
      })
      .join('') || '<p>' + t('none') + '</p>' + btn('allStops', t('allStops'))
  )
}
function panelContents(s: State, memories: Record<number, Registration>) {
  switch (s.panel) {
    case 'views':
      return `<section class="locations">${destinations.map((section, i) => `<div><h3>${icon([Piano, Landmark, Footprints][i])} ${t(section.name)}</h3>${section.views.map((v) => btn('view:' + v, t(v) + (v === s.view ? icon(Check) : ''), '', s.view === v)).join('')}</div>`).join('')}</section>`
    case 'stops':
      return `<div class="filter"><input type="search" placeholder="${t('search')}" aria-label="${t('search')}">
      <select id="division" aria-label="${t('stops')}">${['all', 'manual', 'drawn', ...divisions].map((x) => `<option value="${x}" ${x === s.filter ? 'selected' : ''}>${x === 'manual' ? t('manual') + ' · ' + s.manual : divisions.some((d) => d === x) ? x : t(x as Phrase)}</option>`).join('')}</select>
      ${btn('cancel', t('cancel'))}</div><section id="list">${stopList(s)}</section>`
    case 'preset':
      return `<section class="choose">${presetsText.map((p, i) => btn('set:' + i, p[lang] + (i === s.preset ? icon(Check) : ''), '', i === s.preset)).join('')}
      <h3>${t('saved')}</h3><div class="slots">${Array.from({ length: 12 }, (_, i) => btn('slot:' + (i + 1), '' + (i + 1), '', s.slot === i + 1, memories[i + 1] ? 'used' : '')).join('')}</div>
      <div class="save">${btn('save', t('save'))}${memories[s.slot] ? btn('erase', t('clear')) + btn('recall', t('recall')) : t('empty')}</div></section>`
    case 'couplers':
      return `<section><h3>${t('across')}</h3><div class="pairs">${transfers
        .map((link) => {
          const [a, b] = link.id.split('-')
          return btn(
            'link:' + link.id,
            (a === 'Reeds' || a === 'Tubas' ? t(a) : a) + ' → ' + b,
            '',
            s.reg.links.includes(link.id),
          )
        })
        .join('')}</div><h3>${t('switches')}</h3><div class="pairs">${octaves
        .map((link) => {
          const [a, b] = link.split(' ')
          return btn(
            'link:' + link,
            a + ' · ' + t(b === '+' ? 'plus' : b === '−' ? 'minus' : 'off'),
            '',
            s.reg.links.includes(link),
          )
        })
        .join('')}</div></section>`
    case 'swell':
      return `<section>${boxes
        .map(
          (box) => `<div class="shutter">${range(box, Math.round(100 * s.reg.shutters[box]), box)}
      ${btn('trem:' + box, t('trem'), '', s.reg.trem.includes(box))}</div>`,
        )
        .join('')}</section>`
    case 'sound':
      return `<section>${range('volume', Math.round(s.mix.volume * 100), t('volume'))}
        <h3>${t('acoustics')}</h3><div class="pairs">
          ${(['hall', 'cathedral'] as const).map((key) => btn('acoustic:' + key, t(key), '', s.mix.room === acoustics[key].room && s.mix.decay === acoustics[key].decay)).join('')}
        </div>
        ${range('room', Math.round(s.mix.room * 100), t('room'))}
        ${range('decay', s.mix.decay ?? acoustics.hall.decay, t('decay'), 1, 10, ' s')}
        <p>${t('soundHelp')}</p>
        ${range('concert', s.mix.concert, t('concert'), 415, 466, ' Hz')}</section>`
    case 'help':
      return `<section><h3>${icon(BookOpen)} ${t('play')}</h3><p>${t('note')}</p><p>${t('shortcuts')}</p><p class="quick-help">${t('quickHelp')}</p><p>${t('tutorial')}</p>
      <p>${t('demoHelp')}</p>
      <h3>${t('see')}</h3><p>${t('hint')}</p><p>${t('useDesk')}</p><p>${t('deskControls')}</p><p>${t('about')}</p></section>`
  }
}
export function panel(s: State, memories: Record<number, Registration>) {
  return s.panel
    ? `<div class="title">${t(s.panel)}${tool('close', X, 'close')}</div>${panelContents(s, memories)}`
    : ''
}
export function monitor(s: State) {
  const ranks = stops
    .filter((st) => st.feet && !st.source)
    .map((st) =>
      Array.from(
        { length: st.intervals.length || 1 },
        (_, i) =>
          `<option value="${st.number}:${i}">${st.number} · ${stopTitle(st)} ${st.intervals.length ? '· ' + (i + 1) : ''}</option>`,
      ).join(''),
    )
    .join('')
  return `<div class="glass detail">${s.backTo ? btn('returnFromRank', icon(ChevronLeft) + t(s.backTo.fromList ? 'stops' : s.backTo.view), '', false, 'return-from-rank') : ''}<button class="tour" data-act="${s.view === 'passage' ? 'inside' : 'passage'}">${s.view === 'passage' ? icon(Wind) + t('windSection') : icon(Footprints) + t('passage')}</button><h3>${t('rank')}</h3><select id="rank" aria-label="${t('rank')}">${ranks}</select>
    <label><input type="checkbox" id="follow" ${s.following ? 'checked' : ''}> ${t('auto')}</label>
    <label style="${s.view === 'passage' ? 'display:none' : ''}"><input type="checkbox" id="metric" ${s.metric ? 'checked' : ''}> ${t('scale')}</label>
    <small class="try-pipes">${t('tryPipe')}</small>
    <h3>${t('active')}</h3><div id="valves"></div></div>
    <div class="glass detail"><h3>${t('supply')}</h3>
    ${divisions.map((division, i) => `<div class="gauge">${division}<output>100%</output><meter id="g${i}" min="0" max="110" value="100"></meter></div>`).join('')}
    <small>${t(s.metric || s.view === 'passage' ? 'metric' : 'windhelp')}</small></div>`
}

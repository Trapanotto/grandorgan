import './style.css'
import { Action, presets, registration, type Key, type Pipe, type Registration } from './instrument/action.ts'
import { applyPiston, pistonRow } from './instrument/pistons.ts'
import { works, chapterAt } from './instrument/concert.ts'
import { acoustics } from './sound/room.ts'
import type { Run } from './sound/player.ts'
import { stop, manuals, boxes, type Box, type Manual } from './instrument/spec.ts'
import { Audio } from './sound/audio.ts'
import type { scene } from './view/scene.ts'
import { RegistrationHistory } from './ui/history.ts'
import { adjacent, allViews, commandFor } from './ui/navigation.ts'
import { interior, initialView, atDesk, type View } from './view/positions.ts'
import { bindPointer, keyboard, mapping, note } from './ui/keyboard.ts'
import {
  cameras,
  clock,
  transport,
  deck,
  header,
  monitor,
  panel,
  stopList,
  type State,
  type Panel,
} from './ui/controls.ts'
import { lang, t, toggleLanguage, type Phrase } from './ui/text.ts'

const $ = <E extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<E>(selector)!
const action = new Action(),
  audio = new Audio()
const s: State = {
  manual: 'Great',
  view: initialView,
  focus: false,
  canUndo: false,
  inConcert: false,
  preset: 2,
  automatic: false,
  piece: 0,
  animate: false,
  filter: 'all',
  query: '',
  reg: structuredClone(presets[2]),
  octave: 4,
  labels: true,
  mix: { ...acoustics.hall, volume: 0.72, concert: 440 },
  source: 69,
  rank: 0,
  following: true,
  metric: false,
  slot: 1,
}
let work = works[0]
action.reg = s.reg
const aside = $('aside')
let memories: Record<number, Registration> = {}
const storage = 'grand-organ.memories.2'
try {
  const decoded = JSON.parse(localStorage.getItem(storage) || '{}')
  for (let i = 1; i <= 12; i++) {
    const value = decoded[i]
    if (
      value &&
      Array.isArray(value.stops) &&
      value.stops.every((n: number) => Number.isInteger(n) && stop(n)) &&
      Array.isArray(value.links) &&
      Array.isArray(value.trem) &&
      boxes.every(
        (b) => Number.isFinite(value.shutters?.[b]) && value.shutters[b] >= 0 && value.shutters[b] <= 1,
      )
    )
      memories[i] = value
  }
} catch {}
let visual: ReturnType<typeof scene> | undefined
let messageTimer = 0
function notify(phrase: Phrase) {
  const box = $('#notice')
  box.textContent = t(phrase)
  box.hidden = false
  clearTimeout(messageTimer)
  messageTimer = window.setTimeout(() => {
    box.hidden = true
  }, 4400)
}
let changes = new RegistrationHistory()
function rejoin() {
  if (!demo) return
  const time = demo.seconds
  demo.current = work.score.findLast((f) => f.at <= time)!.reg
  s.automatic = true
  s.preset = -1
  action.reg = s.reg = structuredClone(demo.current)
}
let sequence = 0
let customAcoustics = false
let demo:
  | {
      savedEdits: RegistrationHistory
      previous: Pick<State, 'manual' | 'preset' | 'reg'>
      seconds: number
      run?: Run
      preview?: number
      current?: Registration
    }
  | undefined
audio.onError = () => {
  if (demo) panic()
  notify('noaudio')
}
function releasePointers() {
  for (const id of action.held.keys()) if (id.startsWith('mouse') || id.startsWith('access')) play(id)
}
let cancelKeys = () => {}
function showDeck() {
  // Preserve pointer capture and held notes while opening panels or changing view.
  const keys = $('#keys')
  const keyset = [s.manual, s.octave, s.labels, lang].join('-')
  if (keys.dataset.keyset !== keyset) {
    releasePointers()
    keys.dataset.keyset = keyset
    keys.innerHTML = keyboard(s.manual, mapping(s.octave, s.manual), s.labels, lang === 1)
    cancelKeys = bindPointer(keys, s.manual, play)
  }
  document.querySelectorAll('footer > .bank, footer > .manuals').forEach((bar) => bar.remove())
  keys.insertAdjacentHTML('beforebegin', deck(s))
  highlight()
}
// Keep native buttons alive across score frames. A note can end between
// pointerdown and click, so freeze the list for that short gesture.
let inspecting: number | undefined
const valveButtons = new Map<number, HTMLButtonElement>()
function releaseInspection(pointer?: number) {
  if (inspecting === undefined || (pointer !== undefined && inspecting !== pointer)) return
  inspecting = undefined
  requestAnimationFrame(() => {
    if (interior(s.view)) highlight()
  })
}
function highlight() {
  const notes = new Set(action.keys.filter((k) => k.manual === s.manual).map((k) => k.midi))
  for (const item of document.querySelectorAll<HTMLElement>('[data-note]')) {
    const on = notes.has(+item.dataset.note!)
    if (item.classList.toggle('on', on) !== (item.getAttribute('aria-pressed') === 'true'))
      item.setAttribute('aria-pressed', '' + on)
  }
  $('#count').textContent = '' + [...action.pipes.values()].filter((p) => !p.percussion).length
  visual?.keys(s.manual, s.slot)
  if (!interior(s.view)) return
  const sounding = [...action.pipes.values()].filter((p) => !p.percussion)
  if (s.following && sounding.length && !sounding.some((p) => p.number === s.source && p.rank === s.rank)) {
    const first = sounding[0]
    s.source = first.number
    s.rank = first.rank
  }
  if (inspecting === undefined) {
    const list = $('#valves')
    for (const [id, button] of valveButtons)
      if (!action.pipes.has(id)) {
        button.remove()
        valveButtons.delete(id)
      }
    for (const p of sounding) {
      let button = valveButtons.get(p.id)
      if (!button) {
        button = document.createElement('button')
        button.dataset.act = ['pipe', p.number, p.rank, p.key].join(':')
        button.title = stop(p.number).name
        const hz = document.createElement('small')
        hz.dataset.hz = String(p.id)
        hz.textContent = '…'
        button.append(p.number + ' · ' + note(p.key), hz)
        valveButtons.set(p.id, button)
        list.append(button)
      }
      button.classList.toggle('active', s.source === p.number && s.rank === p.rank)
    }
  }
  $<HTMLSelectElement>('#rank').value = s.source + ':' + s.rank
  visual?.select(s.source, s.rank, s.metric)
}
function sync() {
  audio.send({
    held: action.held,
    auditions: action.auditions,
    reg: s.reg,
    mix: s.mix,
    run: demo?.run,
    automatic: s.automatic,
  })
  action.update()
  highlight()
}
function audition(pointer: number, pipe?: Pipe) {
  if (action.auditions.get(pointer)?.id === pipe?.id) return
  if (pipe) {
    audio.unlock()
    action.auditions.set(pointer, pipe)
  } else action.auditions.delete(pointer)
  sync()
}
function play(source: string, key?: Key) {
  const held = action.held.get(source)
  if (held?.midi === key?.midi && held?.manual === key?.manual) return
  if (key) {
    audio.unlock()
    if (source.startsWith('desk') && key.manual !== s.manual) shift(key.manual)
    action.held.set(source, key)
  } else action.held.delete(source)
  sync()
  if (key && !action.pipes.size) notify('nodraw')
}
function restore() {
  if (!demo) return
  Object.assign(s, demo.previous)
  s.automatic = false
  action.reg = s.reg
  s.octave = octaves[s.manual]
  action.score = []
  changes = demo.savedEdits
  demo = undefined
}
function stopDemo() {
  restore()
  sync()
  layout()
}
function toggleDemo() {
  if (!demo?.run) {
    audio.unlock()
    if (audio.failed) return notify('noaudio')
  }
  if (!demo) {
    const savedEdits = changes
    changes = new RegistrationHistory()
    demo = { savedEdits, previous: { manual: s.manual, preset: s.preset, reg: s.reg }, seconds: 0 }
    if (!customAcoustics) Object.assign(s.mix, s.piece === 0 ? acoustics.cathedral : acoustics.hall)
    s.manual = work.manual
    s.octave = octaves[s.manual]
    s.preset = -1
    s.automatic = true
    demo.current = work.score[0].reg
    action.reg = s.reg = structuredClone(demo.current)
    s.panel = undefined
  }
  demo.run = demo.run ? undefined : { id: ++sequence, from: demo.seconds, piece: s.piece }
  action.score = []
  sync()
  layout()
}
function showTime(seconds: number) {
  const duration = work.score.at(-1)!.at
  visual?.openScore(work.page(seconds))
  const chapter = $<HTMLSelectElement>('#chapters')
  const current = chapterAt(work, seconds)
  if (chapter.value !== current) chapter.value = current
  const seek = $<HTMLInputElement>('#seek')
  seek.value = String(seconds)
  seek.style.setProperty('--value', (seconds / duration) * 100 + '%')
  const time = clock(seconds) + ' / ' + clock(duration)
  if (seek.getAttribute('aria-valuetext') !== time) {
    seek.setAttribute('aria-valuetext', time)
    $('#transport time').textContent = time
  }
}
function followRegistration(reg: Registration) {
  if (!demo || !s.automatic || demo.current === reg) return
  const changed = demo.current?.stops !== reg.stops || demo.current?.links !== reg.links
  demo.current = reg
  action.reg = s.reg = structuredClone(reg)
  $('[data-act=stops] b').textContent = String(reg.stops.length)
  $('[data-act=couplers] b').textContent = String(reg.links.length)
  if (s.panel === 'stops' && changed) $('#list').innerHTML = stopList(s)
  if (s.panel === 'couplers' && changed) showPanel()
  if (s.panel === 'swell') {
    for (const b of boxes)
      $<HTMLInputElement>('[data-range="' + b + '"]').value = String(Math.round(100 * reg.shutters[b]))
    updateRanges()
  }
}
audio.onProgress = ({ id, seconds, index }) => {
  if (demo?.run?.id !== id) return
  if (seconds >= work.score.at(-1)!.at) return stopDemo()
  demo.seconds = seconds
  if (demo.preview === undefined) showTime(seconds)
  const { keys, reg } = work.score[index]
  if (s.animate && atDesk(s.view)) {
    let next = index
    while (next < work.score.length - 1 && work.score[next + 1].at <= seconds + 0.12) next++
    visual?.playFrame(keys, work.score[next].keys, s.piece !== 0)
  }
  if (keys === action.score) return
  followRegistration(reg)
  action.score = keys
  action.update()
  highlight()
}
function cancelGestures() {
  visual?.cancelGestures()
  cancelKeys()
  walkPointers.clear()
  changes.finish()
}
function panic() {
  cancelGestures()
  const wasPlaying = !!demo
  restore()
  action.reset()
  audio.send('panic')
  if (wasPlaying) layout()
  else highlight()
}
function showPanel() {
  const scroll = aside.className === s.panel ? aside.querySelector('section')?.scrollTop || 0 : 0
  aside.hidden = !s.panel
  aside.className = s.panel || ''
  aside.innerHTML = panel(s, memories)
  if (s.panel === 'stops') $<HTMLInputElement>('[type=search]').value = s.query
  if (s.panel) $('aside section').scrollTop = scroll
  updateRanges()
}
function updateRanges() {
  document.querySelectorAll<HTMLInputElement>('[type=range]').forEach((input) => {
    const v = +input.value
    input.style.setProperty('--value', ((v - +input.min) / (+input.max - +input.min)) * 100 + '%')
    const label = input.parentElement?.querySelector('output')
    if (label) label.textContent = v.toLocaleString(lang ? 'de-DE' : 'en-GB') + (input.dataset.unit ?? '%')
  })
}
function layout() {
  if (demo) demo.preview = undefined
  document.body.classList.toggle('focused', s.focus)
  s.inConcert = !!demo
  s.canUndo = changes.length > 0
  document.documentElement.lang = lang ? 'de' : 'en'
  $('header').innerHTML = header(s)
  $('#controls').innerHTML = cameras(s)
  $('#transport').innerHTML = transport(s.piece, demo?.seconds, !!demo?.run, s.animate)
  visual?.showPerformer(s.animate && !!demo?.run)
  if (demo) showTime(demo.seconds)
  else visual?.openScore(work.page(0))
  inspecting = undefined
  valveButtons.clear()
  $('#inspector').innerHTML = interior(s.view) ? monitor(s) : ''
  showDeck()
  showPanel()
}
function go(view: View) {
  visual?.cancelGestures()
  if (!interior(view)) s.backTo = undefined
  if (view === 'bench' && s.view !== 'bench') seatedFromWalk = s.view === 'walk'
  s.view = view
  s.panel = undefined
  visual?.go(view)
  layout()
}
function recall(reg: Registration, index = -1) {
  changes.remember(s)
  s.automatic = false
  action.reg = s.reg = structuredClone(reg)
  s.preset = index
  s.panel = undefined
  sync()
  layout()
}
function toggle<V>(list: V[], value: V) {
  const index = list.indexOf(value)
  if (index === -1) list.push(value)
  else list.splice(index, 1)
}
const octaves: Record<Manual, number> = { Choir: 4, Great: 4, Swell: 4, Solo: 4, Pedal: 3 }
function shift(manual: Manual, step = 0) {
  s.manual = manual
  s.octave = octaves[manual] = Math.max(2, Math.min(manual === 'Pedal' ? 4 : 6, octaves[manual] + step))
  showDeck()
  if (s.panel === 'stops') showPanel()
}
let beforeMute = 0.72
let seatedFromWalk = false
function click(id: string) {
  const [which, arg, rank] = id.split(':')
  switch (which) {
    case 'inspect': {
      const draw = stop(+arg)
      if (!draw.feet) return
      s.following = false
      s.source = draw.source || draw.number
      s.rank = 0
      if (!interior(s.view))
        s.backTo = {
          view: s.view,
          fromList: s.panel === 'stops',
          scroll: aside.querySelector('section')?.scrollTop ?? 0,
        }
      go('inside')
      return
    }
    case 'returnFromRank': {
      const origin = s.backTo
      if (!origin) return
      go(origin.view)
      if (origin.fromList) {
        s.panel = 'stops'
        layout()
        $('#list').scrollTop = origin.scroll
      }
      return
    }
    case 'view':
      if (allViews.includes(arg as View)) {
        go(arg as View)
        if (arg === 'passage' || arg === 'walk') notify(arg === 'passage' ? 'passageHelp' : 'walkHelp')
      }
      return
    case 'focus':
      s.focus = !s.focus
      s.panel = undefined
      layout()
      if (s.focus) notify('focusHint')
      return
    case 'undo': {
      const previous = changes.pop()
      if (!previous) return
      if (previous.automatic) rejoin()
      else {
        action.reg = s.reg = previous.reg
        s.automatic = false
        s.preset = previous.preset
      }
      sync()
      layout()
      return
    }
    case 'automatic':
      if (!demo || s.automatic) return
      changes.remember(s)
      rejoin()
      sync()
      layout()
      return
    case 'allStops':
      s.query = ''
      s.filter = 'all'
      showPanel()
      return
    case 'performer':
      s.animate = !s.animate
      layout()
      return
    case 'demo':
      toggleDemo()
      return
    case 'acoustic':
      customAcoustics = true
      Object.assign(s.mix, acoustics[arg as keyof typeof acoustics])
      sync()
      showPanel()
      return
    case 'endDemo':
      stopDemo()
      return
    case 'hall':
      go('panorama')
      return
    case 'console':
      go(initialView)
      return
    case 'stand':
      go(seatedFromWalk ? 'walk' : initialView)
      return
    case 'sit':
      go('bench')
      return
    case 'walk':
      go(s.view === 'walk' ? initialView : 'walk')
      if (s.view === 'walk') notify('walkHelp')
      return
    case 'passage':
      go('passage')
      notify('passageHelp')
      return
    case 'inside':
      go(which)
      return
    case 'prev':
    case 'next': {
      go(adjacent(s.view, which === 'prev' ? -1 : 1))
      return
    }
    case 'closer':
    case 'farther':
      visual?.zoom(which === 'closer' ? -1 : 1)
      return
    case 'reset':
      visual?.go(s.view)
      return
    case 'full':
      if (document.fullscreenElement) void document.exitFullscreen()
      else void document.documentElement.requestFullscreen()
      return
    case 'mute':
      if (s.mix.volume) {
        beforeMute = s.mix.volume
        s.mix.volume = 0
      } else s.mix.volume = beforeMute
      sync()
      break
    case 'lang':
      toggleLanguage()
      break
    case 'manual':
      shift(arg as Manual)
      return
    case 'up':
    case 'down':
      shift(s.manual, which === 'up' ? 1 : -1)
      return
    case 'keys':
      s.labels = !s.labels
      break
    case 'panic':
      panic()
      return
    case 'close':
      s.panel = undefined
      break
    case 'cancel':
      recall(registration())
      return
    case 'set':
      recall(presets[+arg], +arg)
      return
    case 'slot':
      s.slot = +arg
      visual?.keys(s.manual, s.slot)
      showPanel()
      return
    case 'advance':
    case 'back':
      for (let i = 1; i <= 12; i++) {
        const number = 1 + ((s.slot - 1 + (which === 'advance' ? i : -i) + 12) % 12)
        if (memories[number]) {
          s.slot = number
          recall(memories[number])
          return
        }
      }
      s.panel = 'preset'
      layout()
      notify('empty')
      return
    case 'divisional': {
      const piston = pistonRow(arg as Manual)[+rank]
      recall(applyPiston(s.reg, piston, piston.slot ? memories[piston.slot] : undefined))
      return
    }
    case 'piston':
      s.slot = +arg
      if (memories[s.slot]) recall(memories[s.slot])
      else {
        s.panel = 'preset'
        layout()
        notify('empty')
      }
      return
    case 'erase':
    case 'save':
      if (which === 'erase') delete memories[s.slot]
      else memories[s.slot] = structuredClone(s.reg)
      try {
        localStorage.setItem(storage, JSON.stringify(memories))
        notify(which === 'erase' ? 'empty' : 'stored')
      } catch {
        notify('noStorage')
      }
      showPanel()
      return
    case 'recall':
      recall(memories[s.slot])
      return
    case 'pipe':
      s.following = false
      s.source = +arg
      s.rank = +rank
      $<HTMLInputElement>('#follow').checked = false
      highlight()
      if (s.view === 'passage') visual?.examine(+id.split(':')[3])
      return
    case 'link':
    case 'stop':
    case 'trem':
      changes.remember(s)
      s.automatic = false
      if (which === 'link') toggle(s.reg.links, arg)
      if (which === 'stop') toggle(s.reg.stops, +arg)
      if (which === 'trem') toggle(s.reg.trem, arg as Box)
      s.preset = -1
      sync()
      break
    default:
      s.panel = s.panel === which ? undefined : (which as Panel)
      if (s.panel === 'stops') {
        s.query = ''
        s.filter = 'all'
      }
  }
  layout()
}
document.addEventListener('click', (e) => {
  const item = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')
  if (item) {
    click(item.dataset.act!)
    if (e.detail === 0) {
      const follow = Array.from(document.querySelectorAll<HTMLElement>('[data-act]')).find(
        (el) => el.dataset.act === item.dataset.act && el.getClientRects().length > 0,
      )
      follow?.focus({ preventScroll: true })
    }
  }
})
// While dragging, preview the time without firing all crossed chords.
document.addEventListener('change', (e) => {
  const input = e.target as HTMLInputElement
  if (input.dataset.range) changes.finish()
  if (input.id === 'repertoire' && !demo) {
    s.piece = +input.value
    work = works[s.piece]
    layout()
    return
  }
  if (!demo || (input.id !== 'seek' && input.id !== 'chapters')) return
  demo.preview = undefined
  demo.seconds = input.id === 'chapters' ? work.chapters[input.value] : +input.value
  if (input.id === 'chapters') input.blur()
  if (demo.seconds >= work.score.at(-1)!.at) return stopDemo()
  showTime(demo.seconds)
  const target = demo.seconds
  followRegistration(work.score.findLast((f) => f.at <= target)!.reg)
  action.score = []
  if (demo.run) {
    demo.run = { id: ++sequence, from: demo.seconds, piece: s.piece }
  }
  sync()
})
document.addEventListener('input', (e) => {
  const input = e.target as HTMLInputElement
  if (input.id === 'seek' && demo) {
    demo.preview = +input.value
    showTime(demo.preview)
    return
  }
  if (input.type === 'search') {
    s.query = input.value
    $('#list').innerHTML = stopList(s)
    return
  }
  if (input.id === 'division') {
    s.filter = input.value
    $('#list').innerHTML = stopList(s)
    input.blur()
    return
  }
  if (input.id === 'rank') {
    const [n, r] = input.value.split(':')
    click('pipe:' + n + ':' + r)
    input.blur()
    return
  }
  if (input.id === 'follow') {
    s.following = input.checked
    highlight()
    return
  }
  if (input.id === 'metric') {
    s.metric = input.checked
    layout()
    return
  }
  if (!input.dataset.range) return
  const key = input.dataset.range
  if (key === 'volume' || key === 'room' || key === 'concert' || key === 'decay') {
    s.mix[key] = key === 'concert' || key === 'decay' ? +input.value : +input.value / 100
    if (key === 'room' || key === 'decay') {
      customAcoustics = true
      for (const profile of ['hall', 'cathedral'] as const) {
        const { room, decay } = acoustics[profile]
        document
          .querySelector('[data-act="acoustic:' + profile + '"]')
          ?.classList.toggle('active', s.mix.room === room && s.mix.decay === decay)
      }
    }
    if (key === 'volume') {
      document
        .querySelectorAll<HTMLInputElement>('[data-range=volume]')
        .forEach((el) => (el.value = input.value))
      const tpl = document.createElement('template')
      tpl.innerHTML = header(s)
      $('[data-act=mute]').replaceWith(tpl.content.querySelector('[data-act=mute]')!)
    }
  } else {
    takeOverShutters(input)
    s.reg.shutters[key as Box] = +input.value / 100
  }
  updateRanges()
  sync()
})
const walkPointers = new Map<number, string>()
document.addEventListener('pointerdown', (e) => {
  if (s.panel === 'views' && !(e.target as HTMLElement).closest('aside,#controls,header,footer'))
    click('close')
  if ((e.target as HTMLElement).closest('#valves button')) inspecting = e.pointerId
  const button = (e.target as HTMLElement).closest<HTMLElement>('[data-step]')
  if (!button) return
  e.preventDefault()
  button.setPointerCapture(e.pointerId)
  visual?.changeStep(button.dataset.step!, true)
  walkPointers.set(e.pointerId, button.dataset.step!)
})
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    visual?.clearWalk()
    walkPointers.clear()
    if (!s.panel || action.held.size || action.auditions.size) panic()
    if (s.panel) click('close')
    return
  }
  const el = e.target as HTMLElement
  if (el.matches('input[type=search]')) {
    if (e.code === 'Enter') {
      e.preventDefault()
      const results = document.querySelectorAll<HTMLElement>('#list [data-act^="stop:"]')
      if (results.length === 1) click(results[0].dataset.act!)
      el.blur()
    }
    return
  }
  if (el.matches('select') || e.defaultPrevented) return
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z' && changes.length) {
    e.preventDefault()
    if (!e.repeat) click('undo')
    return
  }
  if (e.metaKey || e.altKey || e.ctrlKey) return
  if (s.panel === 'views' && e.code.startsWith('Arrow')) {
    e.preventDefault()
    const columns = Array.from(aside.querySelectorAll<HTMLElement>('.locations>div'))
    const groups = columns.map((col) => Array.from(col.querySelectorAll<HTMLElement>('button')))
    const col = groups.findIndex((group) => group.includes(el))
    if (col === -1) aside.querySelector<HTMLElement>('.locations .active')?.focus()
    else {
      const row = groups[col].indexOf(el)
      const direction = e.code === 'ArrowRight' || e.code === 'ArrowDown' ? 1 : -1
      const vertical = e.code === 'ArrowUp' || e.code === 'ArrowDown'
      const group = groups[vertical ? col : (col + direction + groups.length) % groups.length]
      group[
        vertical ? (row + direction + group.length) % group.length : Math.min(row, group.length - 1)
      ]?.focus()
    }
    return
  }
  const cmd = commandFor(e.code)
  if (cmd) {
    e.preventDefault()
    if (!e.repeat) {
      click(cmd)
      if (cmd === 'stops' && s.panel === 'stops') {
        s.filter = 'manual'
        showPanel()
      }
      if (cmd === 'views' && s.panel === 'views')
        aside.querySelector<HTMLElement>('.locations .active')?.focus()
    }
    return
  }
  if (
    (s.view === 'walk' || s.view === 'passage') &&
    e.code.startsWith('Arrow') &&
    !el.matches('input[type=range]')
  ) {
    e.preventDefault()
    visual?.changeStep(e.code, true)
    return
  }
  if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
    if (el.matches('input')) return
    e.preventDefault()
    shift(s.manual, e.code === 'ArrowLeft' ? -1 : 1)
    return
  }
  if (e.repeat) return
  if (/^Digit[1-5]$/.test(e.code)) {
    shift(manuals[+e.code.slice(-1) - 1])
    return
  }
  const midi = mapping(s.octave, s.manual).get(e.code === 'KeyZ' ? 'KeyY' : e.code)
  if (midi) {
    e.preventDefault()
    play(e.code, { manual: s.manual, midi })
  }
})
window.addEventListener('keyup', (e) => {
  visual?.changeStep(e.code, false)
  play(e.code)
  play('access' + e.code)
})
for (const event of ['pointerup', 'pointercancel'] as const) {
  window.addEventListener(event, (e) => {
    releaseInspection(e.pointerId)
    const dir = walkPointers.get(e.pointerId)
    if (dir) {
      walkPointers.delete(e.pointerId)
      visual?.changeStep(dir, false)
    }
    play('mouse' + e.pointerId)
  })
}
function releaseLiveKeys() {
  releaseInspection()
  cancelGestures()
  if (!demo) return panic()
  if (!action.held.size && !action.auditions.size) return
  action.held.clear()
  action.auditions.clear()
  sync()
}
window.addEventListener('blur', releaseLiveKeys)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) releaseLiveKeys()
})

function takeOverShutters(gesture: object) {
  changes.remember(s, gesture)
  s.canUndo = true
  $('#undo-control').hidden = false
  if (demo) $('#auto-control').hidden = false
  s.automatic = false
  s.preset = -1
  $('[data-act=preset] span').textContent = t('custom')
}
layout()
void import('./view/scene.ts')
  .then(({ scene }) => {
    visual = scene($('#room'), action, audio, play, click, audition, (box, value, gesture) => {
      takeOverShutters(gesture)
      s.reg.shutters[box] = value
      if (s.panel === 'swell') showPanel()
      sync()
    })
    visual.go(s.view, true)
    visual.showPerformer(!!demo?.run && s.animate)
    visual.openScore(work.page(demo?.seconds ?? 0))
    highlight()
  })
  .catch((error) => {
    console.error(error)
    notify('unsupported')
  })
setInterval(() => {
  const stats = audio.stats
  if (!stats) return
  $('#pressure').textContent = (stats.trunk * 100).toFixed(1) + '%'
  document
    .querySelectorAll('.signal em')
    .forEach((bar, i) => bar.classList.toggle('lit', stats.peak * 23 > i + 0.04))
  if (interior(s.view))
    stats.pressure.forEach((v, i) => {
      const meter = $<HTMLMeterElement>('#g' + i)
      meter.value = v * 100
      meter.previousElementSibling!.textContent = (v * 100).toFixed(1) + '%'
    })
  if (interior(s.view))
    for (const el of document.querySelectorAll<HTMLElement>('[data-hz]')) {
      const voice = stats.speech[Number(el.dataset.hz)]
      if (!voice?.open) {
        el.textContent = '…'
        continue
      }
      const midi = Math.round(69 + 12 * Math.log2(voice.hz / s.mix.concert))
      el.textContent = '→ ' + note(midi) + ' · ' + voice.hz.toFixed(1) + ' Hz'
    }
}, 66)

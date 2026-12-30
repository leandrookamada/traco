import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { downloadImage } from '../export.ts'
import {
  arrowHead, autoLayout, bounds, fillPositions, freeSpot, groupAt, groupBox, groupBoxes, labelPoint, LINE, nodeBox, nodeSize, pathOf, placeChild, route, snap, wrapText,
} from '../geometry.ts'
import type { Pt } from '../geometry.ts'
import { HELP } from '../help.ts'
import { calm, ghost, GLIDE, keysOf, mixDoc, mixView, moved, places, progress } from '../motion.ts'
import type { View } from '../motion.ts'
import { parseFlow, pruneExtra, serializeFlow } from '../md.ts'
import { ancestors, dropEmptyGroups, insert, nextId, NODE_TYPES, nodesIn, pick, usedIds } from '../model.ts'
import type { Direction, FlowDoc, FlowNode, NodeType } from '../model.ts'
import { ACTIONS, comboOf, showCombo } from '../shortcuts.ts'
import type { Action, Combos } from '../shortcuts.ts'
import { Icon } from './Icon.tsx'
import { Markdown, toggleCheckbox } from './Markdown.tsx'
import { Shape } from './Shape.tsx'
import { Writing } from './Writing.tsx'
import type { Field } from './Writing.tsx'

/* Chaves de seleção: "n:id" nó, "e:id" seta, "k:id" nota, "g:id" grupo. */
interface Editing { key: string; draft: string; isNew: boolean }
type Drag =
  | { kind: 'pan'; start: Pt; view: View; clear: boolean }
  | { kind: 'move'; start: Pt; base: FlowDoc; key: string; additive: boolean; frame?: boolean }
  | { kind: 'resize'; start: Pt; base: FlowDoc; id: string }
  | { kind: 'link'; start: Pt; from: string }
  | { kind: 'box'; start: Pt; keep: string[] }

const CREATE = new Set<string>(NODE_TYPES.map((t) => t.type))
const TURN: Record<Direction, Direction> = { TD: 'LR', TB: 'LR', LR: 'TD', BT: 'RL', RL: 'BT' }
const MIN_Z = 0.1
const MAX_Z = 3

function withDraft(doc: FlowDoc, ed: Editing | null): FlowDoc {
  if (!ed) return doc
  const id = ed.key.slice(2)
  if (ed.key[0] === 'n') return { ...doc, nodes: doc.nodes.map((n) => (n.id === id ? { ...n, label: ed.draft } : n)) }
  if (ed.key[0] === 'e') return { ...doc, edges: doc.edges.map((e) => (e.id === id ? { ...e, label: ed.draft } : e)) }
  if (ed.key[0] === 'g') return { ...doc, groups: doc.groups.map((g) => (g.id === id ? { ...g, label: ed.draft } : g)) }
  return { ...doc, notes: doc.notes.map((k) => (k.id === id ? { ...k, text: ed.draft } : k)) }
}

/** Nós e grupos arrastados para dentro de um grupo passam a fazer parte dele. */
function adopt(doc: FlowDoc, sel: string[]): FlowDoc {
  const moved = nodesIn(doc, sel)
  const rest = { ...doc, nodes: doc.nodes.filter((n) => !moved.has(n.id)) }
  const home = (now: string | undefined, p: Pt | null) => {
    const target = p ? groupAt(rest, p) : undefined
    return target === undefined || ancestors(doc, now).includes(target) ? now : target
  }
  return dropEmptyGroups({
    ...doc,
    nodes: doc.nodes.map((n) => (sel.includes(`n:${n.id}`) ? { ...n, group: home(n.group, n) } : n)),
    groups: doc.groups.map((g) => (sel.includes(`g:${g.id}`) ? { ...g, parent: home(g.parent, groupBox(doc, g.id)) } : g)),
  })
}

function branchLabel(doc: FlowDoc, from: string): string {
  if (doc.nodes.find((n) => n.id === from)?.type !== 'decisao') return ''
  const used = doc.edges.filter((e) => e.from === from).map((e) => e.label.trim().toLowerCase())
  return !used.includes('sim') ? 'Sim' : !used.includes('não') ? 'Não' : ''
}

function addEdge(doc: FlowDoc, from: string, to: string): FlowDoc {
  if (doc.edges.some((e) => e.from === from && e.to === to)) return doc
  const id = nextId('e', doc.edges.map((e) => e.id))
  return { ...doc, edges: [...doc.edges, { id, from, to, label: branchLabel(doc, from), op: '-->' }] }
}

interface Props {
  name: string
  initial: FlowDoc
  combos: Combos
  showCode: boolean
  onCloseCode: () => void
  onChange: (text: string) => void
  onToast: (text: string) => void
}

export function FlowEditor({ name, initial, combos, showCode, onCloseCode, onChange, onToast }: Props) {
  const stage = useRef<HTMLDivElement>(null)
  const ghosts = useRef<HTMLDivElement>(null)
  const [, redraw] = useState(0)
  /* O estado fica em refs para que atalhos rápidos em sequência sempre leiam o valor mais novo. */
  const s = useRef({
    doc: null as unknown as FlowDoc,
    past: [] as FlowDoc[],
    future: [] as FlowDoc[],
    sel: [] as string[],
    editing: null as Editing | null,
    linking: null as string | null,
    view: { x: 0, y: 0, z: 1 } as View,
    drag: null as Drag | null,
    moved: false,
    line: null as { from: string; to: Pt } | null,
    box: null as { a: Pt; b: Pt } | null,
    /** Menu do botão direito, em pixels da janela. */
    menu: null as Pt | null,
    /** Nó debaixo da seta que está sendo arrastada. */
    over: null as string | null,
    /** O que já estava no arquivo aberto: não é animado como novo. */
    still: new Set<string>(),
    /** Deslizamentos em andamento e o que está na tela neste instante. */
    flow: null as { start: number; from: Map<string, Pt> } | null,
    cam: null as { start: number; from: View } | null,
    shown: new Map<string, Pt>(),
    shownView: { x: 0, y: 0, z: 1 } as View,
    raf: 0,
  }).current
  if (!s.doc) {
    s.doc = fillPositions(initial)
    s.still = new Set(keysOf(s.doc))
  }
  const draw = () => redraw((n) => n + 1)

  /* ---------- movimento ---------- */

  function tick() {
    const now = performance.now()
    if (s.flow && now - s.flow.start >= GLIDE) s.flow = null
    if (s.cam && now - s.cam.start >= GLIDE) s.cam = null
    s.raf = s.flow || s.cam ? requestAnimationFrame(tick) : 0
    draw()
  }
  const animate = () => { if (!s.raf) s.raf = requestAnimationFrame(tick) }
  useEffect(() => () => { cancelAnimationFrame(s.raf); s.raf = 0 }, [])

  /** Troca o documento: o que sai some no lugar, o que entra é desenhado e o que mudou de lugar desliza. */
  function swap(next: FlowDoc) {
    const quiet = calm()
    const keep = new Set(keysOf(next))
    for (const key of keysOf(s.doc)) {
      if (keep.has(key)) continue
      s.still.delete(key)
      if (!quiet) ghost(stage.current!, ghosts.current!, key)
    }
    const from = moved(s.shown, next)
    s.flow = from.size && !quiet ? { start: performance.now(), from } : null
    if (s.flow) animate()
    s.doc = next
  }

  /** Leva a câmera até `view` deslizando. */
  function aim(view: View) {
    if (view.x === s.view.x && view.y === s.view.y && view.z === s.view.z) return
    s.view = view
    if (calm()) return
    s.cam = { start: performance.now(), from: s.shownView }
    animate()
  }

  /** O usuário pegou no quadro: a câmera para onde está. */
  function halt() {
    if (s.cam) s.view = s.shownView
    s.cam = null
    s.flow = null
  }

  /* ---------- documento e histórico ---------- */

  const save = () => onChange(serializeFlow(withDraft(s.doc, s.editing)))

  function commit(next: FlowDoc, merge = false) {
    if (next === s.doc) return
    if (!merge) {
      s.past = [...s.past.slice(-199), s.doc]
      s.future = []
    }
    swap(next)
    save()
    draw()
  }

  /** Grava tirando grupos vazios e estilos do que deixou de existir. */
  function commitClean(next: FlowDoc) {
    const clean = dropEmptyGroups(next)
    commit({ ...clean, extra: pruneExtra(s.doc, clean) })
  }

  function travel(from: 'past' | 'future', to: 'past' | 'future') {
    const target = s[from][s[from].length - 1]
    if (!target) return
    s[from] = s[from].slice(0, -1)
    s[to] = [...s[to], s.doc]
    swap(target)
    s.linking = null
    save()
    draw()
  }

  function edit(key: string, isNew = false) {
    finishEdit()
    const id = key.slice(2)
    const draft = key[0] === 'n' ? s.doc.nodes.find((n) => n.id === id)?.label
      : key[0] === 'e' ? s.doc.edges.find((e) => e.id === id)?.label
      : key[0] === 'g' ? s.doc.groups.find((g) => g.id === id)?.label
      : s.doc.notes.find((k) => k.id === id)?.text
    if (draft === undefined) return
    s.editing = { key, draft, isNew }
    s.sel = [key]
    draw()
  }

  function finishEdit(key?: string, cancel = false) {
    const ed = s.editing
    if (!ed || (key && ed.key !== key)) return
    s.editing = null
    if (cancel) save()
    else {
      let next = withDraft(s.doc, ed)
      const grown = ed.isNew && next.nodes.find((n) => `n:${n.id}` === ed.key)
      if (grown) {
        // o texto alargou o nó recém-criado: afasta dos vizinhos se encostou
        const others = { ...next, nodes: next.nodes.filter((n) => n !== grown) }
        const spot = freeSpot(others, nodeBox(grown), next.direction === 'LR' || next.direction === 'RL' ? 'y' : 'x', grown.group)
        next = { ...next, nodes: next.nodes.map((n) => (n === grown ? { ...n, ...spot } : n)) }
      }
      if (JSON.stringify(next) !== JSON.stringify(s.doc)) commit(next, ed.isNew)
    }
    draw()
  }

  /** Esc num nó recém-criado e ainda sem texto: desfaz a criação e volta ao nó de onde ele saiu. */
  function undoNewNode(): boolean {
    const ed = s.editing
    if (!ed?.isNew || ed.key[0] !== 'n' || ed.draft.trim()) return false
    const from = s.doc.edges.find((e) => e.to === ed.key.slice(2))?.from
    s.editing = null
    s.sel = from ? [`n:${from}`] : []
    travel('past', 'future')
    return true
  }

  function type(draft: string) {
    if (!s.editing) return
    s.editing = { ...s.editing, draft }
    save()
    draw()
  }

  /* ---------- câmera ---------- */

  const rect = () => stage.current!.getBoundingClientRect()
  const toWorld = (e: { clientX: number; clientY: number }): Pt => {
    const r = rect()
    return { x: (e.clientX - r.left - s.view.x) / s.view.z, y: (e.clientY - r.top - s.view.y) / s.view.z }
  }

  /** Com `at` (roda do mouse) o zoom é imediato; pelos botões e teclas ele desliza. */
  function zoom(factor: number, at?: Pt) {
    if (at) halt()
    const r = rect()
    const p = at ?? { x: r.width / 2, y: r.height / 2 }
    const z = Math.min(MAX_Z, Math.max(MIN_Z, s.view.z * factor))
    const k = z / s.view.z
    const view = { z, x: p.x - (p.x - s.view.x) * k, y: p.y - (p.y - s.view.y) * k }
    if (at) s.view = view
    else aim(view)
    draw()
  }

  function fit(glide = true) {
    const r = rect()
    const b = bounds(s.doc)
    let view = { x: r.width / 2, y: r.height / 3, z: 1 }
    if (b) {
      const z = Math.max(MIN_Z, Math.min(1, (r.width - 120) / b.w, (r.height - 190) / b.h))
      view = { z, x: r.width / 2 - (b.x + b.w / 2) * z, y: (r.height - 70) / 2 - (b.y + b.h / 2) * z }
    }
    if (glide) aim(view)
    else s.view = view
    draw()
  }

  function reveal(x: number, y: number, w: number, h: number) {
    const r = rect()
    const { z } = s.view
    const slide = (lo: number, hi: number, min: number, max: number) => (lo < min ? min - lo : hi > max ? max - hi : 0)
    aim({
      z,
      x: s.view.x + slide((x - w / 2) * z + s.view.x, (x + w / 2) * z + s.view.x, 48, r.width - 48),
      y: s.view.y + slide((y - h / 2) * z + s.view.y, (y + h / 2) * z + s.view.y, 48, r.height - 140),
    })
  }

  useLayoutEffect(() => fit(false), [])

  useEffect(() => {
    const el = stage.current!
    const wheel = (e: WheelEvent) => {
      if ((e.target as Element).closest('textarea')) return
      e.preventDefault()
      const unit = e.deltaMode === 1 ? 32 : 1
      const r = el.getBoundingClientRect()
      if (e.ctrlKey || e.metaKey) {
        const d = Math.max(-60, Math.min(60, e.deltaY * unit))
        zoom(Math.exp(-d * 0.006), { x: e.clientX - r.left, y: e.clientY - r.top })
      } else {
        const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX
        const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY
        halt()
        s.view = { ...s.view, x: s.view.x - dx * unit, y: s.view.y - dy * unit }
        draw()
      }
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  /* ---------- ações ---------- */

  const selectedNodes = () =>
    s.sel.filter((k) => k[0] === 'n').map((k) => s.doc.nodes.find((n) => n.id === k.slice(2))).filter((n) => n !== undefined)

  const center = (): Pt => {
    const r = rect()
    const p = toWorld({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 3 })
    return { x: snap(p.x), y: snap(p.y) }
  }

  function createNode(t: NodeType, parent = selectedNodes().at(-1), at?: Pt) {
    finishEdit()
    // depois do finishEdit o rótulo (e o tamanho) do pai pode ter mudado
    const from = parent && s.doc.nodes.find((n) => n.id === parent.id)
    const size = nodeSize(t, '')
    const p = at ?? (from ? placeChild(s.doc, from, t) : freeSpot(s.doc, { ...size, ...center() }))
    const id = nextId('n', usedIds(s.doc))
    const group = at ? groupAt(s.doc, at) : from?.group
    let next: FlowDoc = { ...s.doc, nodes: [...s.doc.nodes, { id, type: t, label: '', x: p.x, y: p.y, group }] }
    if (from) next = addEdge(next, from.id, id)
    commit(next)
    s.linking = null
    reveal(p.x, p.y, size.w + 60, size.h + 20)
    edit(`n:${id}`, true)
  }

  function createNote() {
    finishEdit()
    const w = 224, h = 136
    const near = selectedNodes().at(-1)
    const b = near && nodeBox(near)
    const c = b ? { x: b.x + b.w / 2 + 40 + w / 2, y: b.y } : center()
    const p = freeSpot(s.doc, { ...c, w, h }, b ? 'y' : 'x')
    const id = nextId('nota', s.doc.notes.map((k) => k.id))
    commit({ ...s.doc, notes: [...s.doc.notes, { id, text: '', x: p.x - w / 2, y: p.y - h / 2, w, h }] })
    reveal(p.x, p.y, w, h)
    edit(`k:${id}`, true)
  }

  function link(from: string, to: string) {
    commit(addEdge(s.doc, from, to))
    const e = s.doc.edges.find((x) => x.from === from && x.to === to)!
    s.sel = [`e:${e.id}`]
    s.linking = null
    draw()
  }

  function remove() {
    const gone = new Set(s.sel)
    if (!gone.size) return
    const goneNodes = nodesIn(s.doc, s.sel)
    const nodes = s.doc.nodes.filter((n) => !goneNodes.has(n.id))
    const left = new Set(nodes.map((n) => n.id))
    s.sel = []
    s.linking = null
    commitClean({
      ...s.doc,
      nodes,
      edges: s.doc.edges.filter((e) => !gone.has(`e:${e.id}`) && left.has(e.from) && left.has(e.to)),
      notes: s.doc.notes.filter((k) => !gone.has(`k:${k.id}`)),
    })
  }

  function group() {
    const parentOf = (k: string) => (k[0] === 'n' ? s.doc.nodes.find((n) => n.id === k.slice(2))?.group : s.doc.groups.find((g) => g.id === k.slice(2))?.parent)
    // o que já está dentro de um grupo selecionado vai junto com ele
    const items = s.sel.filter((k) => 'ng'.includes(k[0]) && !ancestors(s.doc, parentOf(k)).some((a) => s.sel.includes(`g:${a}`)))
    if (!items.length) return onToast('Selecione os nós que vão formar o grupo.')
    const parent = items.every((k) => parentOf(k) === parentOf(items[0])) ? parentOf(items[0]) : undefined
    const id = nextId('g', usedIds(s.doc))
    commitClean({
      ...s.doc,
      nodes: s.doc.nodes.map((n) => (items.includes(`n:${n.id}`) ? { ...n, group: id } : n)),
      groups: [...s.doc.groups.map((g) => (items.includes(`g:${g.id}`) ? { ...g, parent: id } : g)), { id, label: '', parent }],
    })
    edit(`g:${id}`, true)
  }

  function ungroup() {
    const doc = s.doc
    const frames = s.sel.filter((k) => k[0] === 'g').map((k) => k.slice(2))
    if (frames.length) {
      const home = (id: string | undefined) => ancestors(doc, id).find((a) => !frames.includes(a))
      const inside = nodesIn(doc, s.sel)
      s.sel = [...inside].map((id) => `n:${id}`)
      return commitClean({
        ...doc,
        nodes: doc.nodes.map((n) => ({ ...n, group: home(n.group) })),
        groups: doc.groups.filter((g) => !frames.includes(g.id)).map((g) => ({ ...g, parent: home(g.parent) })),
      })
    }
    const leaving = selectedNodes().filter((n) => n.group !== undefined)
    if (!leaving.length) return onToast('Selecione um grupo ou um nó que esteja em um grupo.')
    let next = doc
    for (const n of leaving) {
      const group = ancestors(doc, n.group)[1]
      const rest = dropEmptyGroups({ ...next, nodes: next.nodes.filter((x) => x.id !== n.id) })
      const spot = freeSpot(rest, nodeBox(n), doc.direction === 'LR' || doc.direction === 'RL' ? 'y' : 'x', group)
      next = { ...next, nodes: next.nodes.map((x) => (x.id === n.id ? { ...x, ...spot, group } : x)) }
    }
    commitClean(next)
  }

  function add(part: FlowDoc, dx: number, dy: number) {
    const added = insert(s.doc, part, dx, dy)
    if (!added.sel.length) return
    s.sel = added.sel
    s.linking = null
    commit(added.doc)
  }

  const duplicate = () => add(pick(s.doc, s.sel, true), 32, 32)

  /** Copia como Mermaid, então também dá para colar em outro fluxograma ou programa. */
  function onClipboard(e: ClipboardEvent) {
    const target = e.target as HTMLElement
    if (e.defaultPrevented || document.querySelector('dialog[open]') || target.closest?.('textarea, input:not([type=checkbox])')) return
    if (e.type !== 'paste') {
      const part = pick(s.doc, s.sel)
      if (!part.nodes.length && !part.notes.length) return
      e.preventDefault()
      e.clipboardData!.setData('text/plain', serializeFlow(part))
      if (e.type === 'cut') remove()
      return
    }
    e.preventDefault()
    const text = e.clipboardData!.getData('text/plain')
    const parsed = parseFlow(/^\s*(flowchart|graph)\b/.test(text) ? `\`\`\`mermaid\n${text.trim()}\n\`\`\`\n` : text)
    const part = parsed && fillPositions(parsed)
    const b = part && bounds(part)
    if (!b) return onToast('O que está copiado não é um fluxograma que o quadro entenda.')
    const from = { x: b.x + b.w / 2, y: b.y + b.h / 2 }
    const to = freeSpot(s.doc, { ...center(), w: b.w, h: b.h })
    add(part, snap(to.x - from.x), snap(to.y - from.y))
    reveal(to.x, to.y, b.w, b.h)
    draw()
  }

  function download(format: 'png' | 'svg') {
    flushSync(() => finishEdit()) // a imagem lê as formas e notas já desenhadas
    if (!s.doc.nodes.length && !s.doc.notes.length) return onToast('O quadro está vazio.')
    downloadImage(s.doc, stage.current!, name, format).catch((e: Error) => { console.error(e); onToast(`Não foi possível gerar a imagem: ${e.message}`) })
  }

  function run(action: Action) {
    if (CREATE.has(action)) return createNode(action as NodeType)
    if (action === 'nota') return createNote()
    finishEdit()
    const nodes = selectedNodes()
    if (action === 'ligar') {
      if (nodes.length > 1) {
        let next = s.doc
        for (let i = 1; i < nodes.length; i++) next = addEdge(next, nodes[i - 1].id, nodes[i].id)
        commit(next)
      } else if (nodes.length) {
        s.linking = nodes[0].id
        draw()
      } else onToast('Selecione o nó de onde a seta vai sair.')
    } else if (action === 'trocar') {
      if (!nodes.length) return onToast('Selecione um nó para trocar a forma.')
      const ids = new Set(nodes.map((n) => n.id))
      const i = NODE_TYPES.findIndex((t) => t.type === nodes[0].type)
      const t = NODE_TYPES[(i + 1) % NODE_TYPES.length].type
      commit({ ...s.doc, nodes: s.doc.nodes.map((n) => (ids.has(n.id) ? { ...n, type: t } : n)) })
    } else if (action === 'agrupar') group()
    else if (action === 'desagrupar') ungroup()
    else if (action === 'organizar') {
      if (s.doc.nodes.length) { commit(autoLayout(s.doc)); fit() }
    } else if (action === 'direcao') {
      commit(autoLayout({ ...s.doc, direction: TURN[s.doc.direction] }))
      fit()
    } else if (action === 'imagem') download('png')
    else if (action === 'enquadrar') fit()
  }

  /* ---------- teclado ---------- */

  function arrow(key: string, move: boolean) {
    const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[key]!
    if (move) return moveBy(s.doc, d[0] * 8, d[1] * 8)
    const items = [
      ...s.doc.nodes.map((n) => ({ key: `n:${n.id}`, ...nodeBox(n) })),
      ...(s.linking ? [] : s.doc.notes.map((k) => ({ key: `k:${k.id}`, x: k.x + k.w / 2, y: k.y + k.h / 2, w: k.w, h: k.h }))),
    ]
    const now = items.find((i) => i.key === s.sel.at(-1))
    let best = now ? undefined : items[0]
    let score = Infinity
    if (now) for (const i of items) {
      const along = (i.x - now.x) * d[0] + (i.y - now.y) * d[1]
      const across = Math.abs((i.x - now.x) * d[1]) + Math.abs((i.y - now.y) * d[0])
      if (along > 4 && along + across * 2 < score) { score = along + across * 2; best = i }
    }
    if (!best) return
    s.sel = [best.key]
    reveal(best.x, best.y, best.w, best.h)
    draw()
  }

  function moveBy(base: FlowDoc, dx: number, dy: number, live = false) {
    const sel = new Set(s.sel)
    const moving = nodesIn(base, s.sel)
    const next = {
      ...base,
      nodes: base.nodes.map((n) => (moving.has(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n)),
      notes: base.notes.map((k) => (sel.has(`k:${k.id}`) ? { ...k, x: k.x + dx, y: k.y + dy } : k)),
    }
    if (live) { s.doc = next; draw() } else commit(next)
  }

  function onKey(e: KeyboardEvent) {
    if (e.defaultPrevented || document.querySelector('dialog[open]')) return
    const target = e.target as HTMLElement
    const typing = /^(TEXTAREA|INPUT)$/.test(target.tagName) && (target as HTMLInputElement).type !== 'checkbox'
    if (typing && !target.closest('.stage')) return
    const combo = comboOf(e)
    const action = combo && ACTIONS.find((a) => a.group !== 'Arquivos e tela' && combos[a.id] === combo)
    if (action) {
      e.preventDefault()
      if (!e.repeat) run(action.id)
      return
    }
    if (typing || target.closest('.sidebar')) return

    const ctrl = e.ctrlKey || e.metaKey
    const k = e.key.toLowerCase()
    const hit = () => e.preventDefault()
    if (ctrl && !e.altKey) {
      if (k === 'z') { hit(); if (e.shiftKey) travel('future', 'past'); else travel('past', 'future') }
      else if (k === 'y') { hit(); travel('future', 'past') }
      else if (k === 'd') { hit(); duplicate() }
      else if (k === 'a') {
        hit()
        s.sel = [...s.doc.nodes.map((n) => `n:${n.id}`), ...s.doc.groups.map((g) => `g:${g.id}`), ...s.doc.notes.map((x) => `k:${x.id}`)]
        draw()
      }
      return
    }
    if (e.altKey) return
    if (e.key.startsWith('Arrow')) { hit(); arrow(e.key, e.shiftKey) }
    else if (k === 'delete' || k === 'backspace') { hit(); remove() }
    else if (k === 'escape') { s.sel = []; s.linking = null; draw() }
    else if (k === 'enter' || k === 'f2') {
      if (target.closest('button, a')) return
      const last = s.sel.at(-1)
      if (!last) return
      hit()
      if (s.linking && last[0] === 'n') link(s.linking, last.slice(2))
      else edit(last)
    } else if (k === '+' || k === '=') zoom(1.2)
    else if (k === '-') zoom(1 / 1.2)
  }
  const keyRef = useRef({ onKey, onClipboard })
  keyRef.current = { onKey, onClipboard }
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current.onKey(e)
    const clip = (e: ClipboardEvent) => keyRef.current.onClipboard(e)
    const types = ['copy', 'cut', 'paste'] as const
    window.addEventListener('keydown', h)
    types.forEach((t) => window.addEventListener(t, clip))
    return () => {
      window.removeEventListener('keydown', h)
      types.forEach((t) => window.removeEventListener(t, clip))
    }
  }, [])

  /* ---------- mouse e toque ---------- */

  /** Tudo o que a área toca. Um grupo só entra se a área pegar a moldura inteira. */
  function inArea(a: Pt, b: Pt): string[] {
    const x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x), y1 = Math.min(a.y, b.y), y2 = Math.max(a.y, b.y)
    const touches = (x: number, y: number, w: number, h: number) => x + w / 2 > x1 && x - w / 2 < x2 && y + h / 2 > y1 && y - h / 2 < y2
    return [
      ...s.doc.nodes.filter((n) => { const k = nodeBox(n); return touches(k.x, k.y, k.w, k.h) }).map((n) => `n:${n.id}`),
      ...groupBoxes(s.doc).filter(({ box: g }) => g.x - g.w / 2 > x1 && g.x + g.w / 2 < x2 && g.y - g.h / 2 > y1 && g.y + g.h / 2 < y2).map((g) => `g:${g.id}`),
      ...s.doc.notes.filter((k) => touches(k.x + k.w / 2, k.y + k.h / 2, k.w, k.h)).map((k) => `k:${k.id}`),
    ]
  }

  /** Moldura em volta de vários itens selecionados, que passam a se mover e apagar juntos. */
  function selectionFrame(doc: FlowDoc) {
    const boxes = [
      ...doc.nodes.filter((n) => s.sel.includes(`n:${n.id}`)).map(nodeBox),
      ...groupBoxes(doc).filter((g) => s.sel.includes(`g:${g.id}`)).map((g) => g.box),
      ...doc.notes.filter((k) => s.sel.includes(`k:${k.id}`)).map((k) => ({ x: k.x + k.w / 2, y: k.y + k.h / 2, w: k.w, h: k.h })),
    ]
    if (boxes.length < 2) return null
    const pad = 14
    const left = Math.min(...boxes.map((b) => b.x - b.w / 2)) - pad
    const top = Math.min(...boxes.map((b) => b.y - b.h / 2)) - pad
    return {
      left, top,
      width: Math.max(...boxes.map((b) => b.x + b.w / 2)) + pad - left,
      height: Math.max(...boxes.map((b) => b.y + b.h / 2)) + pad - top,
    }
  }

  function onPointerDown(e: React.PointerEvent) {
    const t = e.target as Element
    if (t.closest('textarea, a, input, button') || s.drag) return
    finishEdit()
    halt()
    const start = { x: e.clientX, y: e.clientY }
    s.moved = false
    const key = t.closest<HTMLElement>('[data-key]')?.dataset.key
    if (e.button === 1 || e.button === 2) s.drag = { kind: 'pan', start, view: s.view, clear: false }
    else if (t.closest('[data-link]')) s.drag = { kind: 'link', start, from: key!.slice(2) }
    else if (t.closest('[data-resize]')) s.drag = { kind: 'resize', start, base: s.doc, id: key!.slice(2) }
    else if (key) {
      if (s.linking) {
        if (key[0] === 'n') link(s.linking, key.slice(2))
        return
      }
      const additive = e.shiftKey || e.ctrlKey || e.metaKey
      if (additive) s.sel = s.sel.includes(key) ? s.sel.filter((k) => k !== key) : [...s.sel, key]
      else if (!s.sel.includes(key)) s.sel = [key]
      s.drag = { kind: 'move', start, base: s.doc, key, additive }
    } else if (t.closest('[data-frame]') && !e.shiftKey) {
      s.drag = { kind: 'move', start, base: s.doc, key: s.sel.find((k) => k[0] !== 'e')!, additive: false, frame: true }
    } else if (e.pointerType === 'touch') s.drag = { kind: 'pan', start, view: s.view, clear: true } // no toque, o dedo move o quadro
    else s.drag = { kind: 'box', start, keep: e.shiftKey ? s.sel : [] }
    draw()
  }

  function onPointerMove(e: React.PointerEvent) {
    const d = s.drag
    if (!d) return
    const px = e.clientX - d.start.x
    const py = e.clientY - d.start.y
    if (!s.moved) {
      if (Math.hypot(px, py) < 4) return
      s.moved = true
      stage.current!.setPointerCapture(e.pointerId)
    }
    const dx = px / s.view.z
    const dy = py / s.view.z
    if (d.kind === 'pan') {
      s.view = { ...d.view, x: d.view.x + px, y: d.view.y + py }
      draw()
    } else if (d.kind === 'move') {
      if (d.key[0] === 'e' || !s.sel.includes(d.key)) return
      const id = d.key.slice(2)
      const node = d.key[0] === 'n' ? d.base.nodes.find((n) => n.id === id) : undefined
      const item = node ?? (d.key[0] === 'g' ? groupBox(d.base, id) : d.base.notes.find((k) => k.id === id))!
      let x = snap(item.x + dx)
      let y = snap(item.y + dy)
      if (node) {
        // encaixa no eixo dos nós ligados, para a seta ficar reta
        for (const edge of d.base.edges) {
          const other = edge.from === id ? edge.to : edge.to === id ? edge.from : null
          const o = other && !s.sel.includes(`n:${other}`) && d.base.nodes.find((n) => n.id === other)
          if (!o) continue
          if (Math.abs(o.x - item.x - dx) < 9) x = o.x
          if (Math.abs(o.y - item.y - dy) < 9) y = o.y
        }
      }
      moveBy(d.base, x - item.x, y - item.y, true)
    } else if (d.kind === 'resize') {
      s.doc = {
        ...d.base,
        notes: d.base.notes.map((k) => (k.id === d.id ? { ...k, w: Math.max(120, snap(k.w + dx)), h: Math.max(64, snap(k.h + dy)) } : k)),
      }
      draw()
    } else if (d.kind === 'link') {
      s.line = { from: d.from, to: toWorld(e) }
      const key = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-key]')?.dataset.key
      s.over = key?.[0] === 'n' && key.slice(2) !== d.from ? key.slice(2) : null
      draw()
    } else {
      s.box = { a: toWorld({ clientX: d.start.x, clientY: d.start.y }), b: toWorld(e) }
      s.linking = null
      s.sel = [...new Set([...d.keep, ...inArea(s.box.a, s.box.b)])]
      draw()
    }
  }

  function onPointerUp(e: React.PointerEvent) {
    const d = s.drag
    if (!d) return
    s.drag = null
    const cancelled = e.type === 'pointercancel'
    if (d.kind === 'pan' && d.clear && !s.moved) { s.sel = []; s.linking = null }
    else if (d.kind === 'pan' && e.button === 2 && !s.moved && !cancelled) {
      // clique simples com o botão direito num nó ou na moldura da seleção; arrastar continua movendo o quadro
      const t = e.target as Element
      const key = t.closest<HTMLElement>('[data-key]')?.dataset.key
      if (key?.[0] === 'n' || t.closest('[data-frame]')) {
        if (key && !s.sel.includes(key)) s.sel = [key]
        s.linking = null
        s.menu = { x: e.clientX, y: e.clientY }
      }
    }
    else if (d.kind === 'move' && !s.moved && !d.additive) s.sel = d.frame ? [] : [d.key]
    else if (d.kind === 'move' || d.kind === 'resize') {
      const done = d.kind === 'move' && s.moved ? adopt(s.doc, s.sel) : s.doc
      s.doc = d.base
      if (s.moved && done !== d.base && !cancelled) commitClean(done)
    } else if (d.kind === 'link' && s.moved && !cancelled) {
      const key = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-key]')?.dataset.key
      if (key?.[0] === 'n') { if (key.slice(2) !== d.from) link(d.from, key.slice(2)) }
      else if (!key || key[0] === 'g') {
        const p = toWorld(e)
        createNode('processo', s.doc.nodes.find((n) => n.id === d.from), { x: snap(p.x), y: snap(p.y) })
      }
    } else if (d.kind === 'box') {
      if (cancelled || (!s.moved && d.keep.length)) s.sel = d.keep
      else if (!s.moved) { s.sel = []; s.linking = null }
    }
    s.line = null
    s.over = null
    s.box = null
    draw()
  }

  function onDoubleClick(e: React.MouseEvent) {
    const t = e.target as Element
    if (t.closest('textarea, a, input, button')) return
    const key = t.closest<HTMLElement>('[data-key]')?.dataset.key
    if (key && (key[0] !== 'g' || t.closest('.group-title'))) edit(key)
    else {
      const p = toWorld(e)
      s.sel = []
      createNode('processo', undefined, { x: snap(p.x), y: snap(p.y) })
    }
  }

  /* ---------- desenho ---------- */

  const { sel, editing, linking } = s
  const view = s.shownView = s.cam ? mixView(s.cam.from, s.view, progress(s.cam.start)) : s.view
  const target = withDraft(s.doc, editing)
  const doc = s.flow ? mixDoc(target, s.flow.from, progress(s.flow.start)) : target
  s.shown = places(doc)
  /** Classes do item; `born` desenha o que foi criado agora. */
  const look = (key: string, base: string) => `${base}${sel.includes(key) ? ' selected' : ''}${s.still.has(key) ? '' : ' born'}`
  const byId = new Map(doc.nodes.map((n) => [n.id, n]))
  const field = (key: string, multiline: boolean) => ({
    autoFocus: true,
    value: editing!.draft,
    onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => type(e.target.value),
    onFocus: (e: React.FocusEvent<HTMLTextAreaElement>) => (multiline ? e.target.setSelectionRange(1e9, 1e9) : e.target.select()),
    onBlur: () => finishEdit(key),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.nativeEvent.isComposing) return
      if (e.key === 'Escape') { e.preventDefault(); if (!undoNewNode()) finishEdit(key, !multiline && !editing!.isNew) }
      else if (e.key === 'Enter' && !e.shiftKey && (!multiline || e.ctrlKey || e.metaKey)) { e.preventDefault(); finishEdit(key) }
    },
  })
  const frame = !editing && !linking && s.drag?.kind !== 'box' ? selectionFrame(doc) : null
  const line = s.line && byId.get(s.line.from)
  const over = s.over && byId.get(s.over)
  const horizontal = doc.direction === 'LR' || doc.direction === 'RL'
  const grid = 24 * view.z * (view.z < 0.5 ? 4 : 1)

  return (
    <div className="flow-editor">
      <div className="board">
      <div
        ref={stage}
        className={`stage${linking ? ' linking' : ''}${s.drag?.kind === 'pan' ? ' panning' : ''}`}
        style={{ backgroundSize: `${grid}px ${grid}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        onDoubleClick={onDoubleClick} onContextMenu={(e) => e.preventDefault()}
      >
        <div className="world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
          {groupBoxes(doc).map(({ id, label, box: b }) => {
            const key = `g:${id}`
            const t = wrapText(label)
            return (
              <div key={id} data-key={key} className={look(key, 'group')}
                style={{ left: b.x - b.w / 2, top: b.y - b.h / 2, width: b.w, height: b.h }}>
                <div className="group-title" title="Dois cliques para renomear" style={{ height: t.h + 10 }}>
                  {editing?.key === key
                    ? <Writing text={label} min={80} field={{ ...field(key, false), 'aria-label': 'Título do grupo', placeholder: 'Título' }} />
                    : t.lines.join('\n')}
                </div>
              </div>
            )
          })}
          {frame && <div className="selection-frame" data-frame style={frame} />}
          <svg className="edges" width="1" height="1">
            {doc.edges.map((e) => {
              const pts = route(byId.get(e.from)!, byId.get(e.to)!, doc.direction, doc.nodes)
              const d = pathOf(pts)
              return (
                <g key={e.id} data-key={`e:${e.id}`} className={look(`e:${e.id}`, 'edge')}>
                  <path className="hit" d={d} />
                  <path className={e.op.includes('.') ? 'wire' : 'wire solid'} pathLength={e.op.includes('.') ? undefined : 1} d={d} strokeDasharray={e.op.includes('.') ? '5 5' : undefined} strokeWidth={e.op.includes('=') ? 3.5 : undefined} />
                  {e.op.endsWith('>') && <polygon points={arrowHead(pts)} />}
                </g>
              )
            })}
            {line && <path className="wire draft" d={over ? pathOf(route(line, over, doc.direction, doc.nodes)) : `M${line.x} ${line.y}L${s.line!.to.x} ${s.line!.to.y}`} />}
          </svg>
          {doc.notes.map((k) => {
            const key = `k:${k.id}`
            return (
              <div key={k.id} data-key={key} className={look(key, 'sticky')}
                style={{ left: k.x, top: k.y, width: k.w, height: k.h }}>
                {editing?.key === key
                  ? <textarea key={key} {...field(key, true)} placeholder="Escreva em Markdown…" aria-label="Texto da nota" />
                  : <div className="sticky-body">
                      {k.text.trim()
                        ? <Markdown text={k.text} onToggle={(l) => commit({ ...s.doc, notes: s.doc.notes.map((x) => (x.id === k.id ? { ...x, text: toggleCheckbox(x.text, l) } : x)) })} />
                        : <span className="faint">Nota vazia</span>}
                    </div>}
                <span className="resize" data-resize />
              </div>
            )
          })}
          {doc.nodes.map((n) => <NodeView key={n.id} node={n} className={`${look(`n:${n.id}`, n.type)}${linking === n.id || s.over === n.id ? ' source' : ''}`}
            field={editing?.key === `n:${n.id}` ? field(`n:${n.id}`, false) : null} />)}
          {doc.edges.map((e) => {
            const key = `e:${e.id}`
            const isEditing = editing?.key === key
            if (!e.label.trim() && !isEditing) return null
            const p = labelPoint(route(byId.get(e.from)!, byId.get(e.to)!, doc.direction, doc.nodes))
            const t = wrapText(e.label)
            return (
              <div key={e.id} data-key={key} className={look(key, 'edge-label')} style={{ left: p.x, top: p.y }}>
                {isEditing
                  ? <Writing text={e.label} min={48} field={{ ...field(key, false), 'aria-label': 'Texto da seta' }} />
                  : t.lines.join('\n')}
              </div>
            )
          })}
          <div ref={ghosts} aria-hidden="true" />
          {s.box && <div className="marquee" style={{
            left: Math.min(s.box.a.x, s.box.b.x), top: Math.min(s.box.a.y, s.box.b.y),
            width: Math.abs(s.box.a.x - s.box.b.x), height: Math.abs(s.box.a.y - s.box.b.y),
          }} />}
        </div>

        {!doc.nodes.length && !doc.notes.length && (
          <div className="empty">
            <p>Aperte <kbd>{showCombo(combos.inicio)}</kbd> para criar o primeiro nó.</p>
            <p>Escreva o texto e já emende o próximo, por exemplo <kbd>{showCombo(combos.processo)}</kbd>. A seta aparece sozinha.</p>
          </div>
        )}
        {linking && <div className="hint">Clique no nó de destino, ou use as setas do teclado e <kbd>Enter</kbd>. <kbd>Esc</kbd> cancela.</div>}
      </div>

      {s.menu && <ContextMenu at={s.menu} label={sel.length > 1 ? `Apagar ${sel.length} itens` : 'Apagar nó'} onDelete={remove} onClose={() => { s.menu = null; draw() }} />}

      <Toolbar combos={combos} run={run} />

      <div className="bars">
        <div className="bar" role="group" aria-label="Histórico e organização">
          <button className="square" aria-label="Desfazer" title="Desfazer (Ctrl + Z)" disabled={!s.past.length} onClick={() => travel('past', 'future')}><Icon name="desfazer" /></button>
          <button className="square" aria-label="Refazer" title="Refazer (Ctrl + Shift + Z)" disabled={!s.future.length} onClick={() => travel('future', 'past')}><Icon name="refazer" /></button>
          <hr />
          <button title={`Organizar tudo (${showCombo(combos.organizar)})`} onClick={() => run('organizar')}><Icon name="organizar" /><span className="text">Organizar</span></button>
          {sel.some((k) => k[0] === 'g')
            ? <button title={`Desagrupar (${showCombo(combos.desagrupar)})`} onClick={() => run('desagrupar')}><Icon name="agrupar" /><span className="text">Desagrupar</span></button>
            : <button title={`Agrupar os nós selecionados (${showCombo(combos.agrupar)})`} onClick={() => run('agrupar')}><Icon name="agrupar" /><span className="text">Agrupar</span></button>}
          <button title={`Mudar para ${horizontal ? 'vertical' : 'horizontal'} e reorganizar (${showCombo(combos.direcao)})`} onClick={() => run('direcao')}>
            <Icon key={String(horizontal)} name={horizontal ? 'horizontal' : 'vertical'} className="redraw" /><span className="text">{horizontal ? 'Horizontal' : 'Vertical'}</span>
          </button>
        </div>
        <div className="bar" role="group" aria-label="Imagem e zoom">
          <button title={`Baixar imagem PNG (${showCombo(combos.imagem)})`} onClick={() => download('png')}><Icon name="baixar" />PNG</button>
          <button title="Baixar imagem SVG" onClick={() => download('svg')}><Icon name="baixar" />SVG</button>
          <hr />
          <button className="square" aria-label="Diminuir zoom" onClick={() => zoom(1 / 1.2)}><Icon name="menos" /></button>
          <button className="percent" title={`Ver tudo (${showCombo(combos.enquadrar)})`} onClick={() => fit()}>{Math.round(view.z * 100)}%</button>
          <button className="square" aria-label="Aumentar zoom" onClick={() => zoom(1.2)}><Icon name="mais" /></button>
        </div>
      </div>
      </div>

      {showCode && <CodePanel doc={doc} onClose={onCloseCode} onToast={onToast} onApply={(next, merge) => { s.sel = []; commit(next, merge) }} />}
    </div>
  )
}

function NodeView({ node, className, field }: { node: FlowNode; className: string; field: Field | null }) {
  const { w, h } = nodeSize(node.type, node.label)
  const t = wrapText(node.label)
  return (
    <div data-key={`n:${node.id}`} className={`node ${className}`}
      style={{ left: node.x - w / 2, top: node.y - h / 2, width: w, height: h }}>
      <Shape type={node.type} w={w} h={h} />
      {field
        ? <Writing text={node.label} min={32} field={{ ...field, 'aria-label': 'Texto do nó' }} />
        : <span className="label" style={{ lineHeight: `${LINE}px` }}>{t.lines.join('\n')}</span>}
      {(['t', 'r', 'b', 'l'] as const).map((side) => <i key={side} className={`port ${side}`} data-link title="Arraste para ligar" />)}
    </div>
  )
}

const TOOLS = [...NODE_TYPES.map(({ type, name }) => ({ id: type, name })), { id: 'nota' as const, name: 'Nota no quadro' }]
const TIP_W = 290

function Toolbar({ combos, run }: { combos: Combos; run: (action: Action) => void }) {
  const [tip, setTip] = useState<{ tool: (typeof TOOLS)[number]; left: number; bottom: number } | null>(null)
  const show = (tool: (typeof TOOLS)[number], button: Element) => {
    const r = button.getBoundingClientRect()
    setTip({ tool, left: Math.max(8, Math.min(r.x + r.width / 2 - TIP_W / 2, innerWidth - TIP_W - 8)), bottom: innerHeight - r.top + 12 })
  }
  const hide = () => setTip(null)
  const open = tip !== null
  useEffect(() => {
    if (!open) return
    // qualquer tecla esconde o cartão, para ele não cobrir o quadro enquanto se cria pelo teclado
    window.addEventListener('keydown', hide, true)
    return () => window.removeEventListener('keydown', hide, true)
  }, [open])
  return (
    <>
      <div className="toolbar" role="toolbar" aria-label="Criar no quadro" onPointerLeave={hide} onScroll={hide}>
        {TOOLS.map((t) => (
          <button key={t.id} aria-label={t.name} aria-describedby={tip?.tool === t ? 'tool-tip' : undefined}
            onPointerEnter={(e) => { if (e.pointerType !== 'touch') show(t, e.currentTarget) }}
            onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) show(t, e.currentTarget) }}
            onBlur={hide} onClick={() => { hide(); run(t.id) }}>
            {t.id === 'nota' ? <span className="note-icon" /> : <Shape type={t.id} w={t.id === 'conector' ? 20 : t.id === 'banco' ? 22 : 28} h={20} />}
            <kbd>{showCombo(combos[t.id])}</kbd>
          </button>
        ))}
      </div>
      {tip && <ToolTip key={tip.tool.id} id={tip.tool.id} name={tip.tool.name} combo={combos[tip.tool.id]} left={tip.left} bottom={tip.bottom} />}
    </>
  )
}

function ToolTip({ id, name, combo, left, bottom }: { id: NodeType | 'nota'; name: string; combo: string; left: number; bottom: number }) {
  const { about, sample, use } = HELP[id]
  const size = id === 'nota' ? null : nodeSize(id, sample)
  return (
    <div className="tool-tip" role="tooltip" id="tool-tip" style={{ left, bottom, width: TIP_W }}>
      <header><strong>{name}</strong><kbd>{showCombo(combo)}</kbd></header>
      <p>{about}</p>
      <div className="tip-sample" aria-hidden="true">
        {id === 'nota' || !size
          ? <span className="tip-note">{sample}</span>
          : <div style={{ position: 'relative', width: size.w, height: size.h }}>
              <NodeView node={{ id: 'exemplo', type: id, label: sample, x: size.w / 2, y: size.h / 2 }} className={`${id} born`} field={null} />
            </div>}
      </div>
      <p><b>Exemplo:</b> {use}</p>
    </div>
  )
}

function ContextMenu({ at, label, onDelete, onClose }: { at: Pt; label: string; onDelete: () => void; onClose: () => void }) {
  const el = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useLayoutEffect(() => {
    // perto da borda, o menu volta para dentro da janela
    const m = el.current!
    m.style.left = `${Math.min(at.x, innerWidth - m.offsetWidth - 8)}px`
    m.style.top = `${Math.min(at.y, innerHeight - m.offsetHeight - 8)}px`
  }, [at])
  useEffect(() => {
    const outside = (e: Event) => { if (!el.current?.contains(e.target as Node)) close.current() }
    const key = (e: KeyboardEvent) => {
      if (['Enter', ' ', 'Tab'].includes(e.key)) return
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation() }
      close.current()
    }
    const leave = () => close.current()
    window.addEventListener('pointerdown', outside, true)
    window.addEventListener('wheel', outside, true)
    window.addEventListener('keydown', key, true)
    window.addEventListener('blur', leave)
    window.addEventListener('resize', leave)
    return () => {
      window.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('wheel', outside, true)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('blur', leave)
      window.removeEventListener('resize', leave)
    }
  }, [])
  return (
    <div ref={el} className="context-menu" role="menu" style={{ left: at.x, top: at.y }} onContextMenu={(e) => e.preventDefault()}>
      <button role="menuitem" autoFocus onClick={() => { onClose(); onDelete() }}>{label}<kbd>Delete</kbd></button>
    </div>
  )
}

function CodePanel({ doc, onApply, onClose, onToast }: { doc: FlowDoc; onApply: (d: FlowDoc, merge: boolean) => void; onClose: () => void; onToast: (t: string) => void }) {
  const text = useMemo(() => serializeFlow(doc), [doc])
  /** Texto em digitação; null = espelha o quadro. */
  const [draft, setDraft] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)
  const merge = useRef(false)
  const change = (value: string) => {
    setDraft(value)
    const parsed = parseFlow(value)
    setInvalid(!parsed)
    if (!parsed) return
    onApply(fillPositions(parsed), merge.current)
    merge.current = true
  }
  const copy = () => navigator.clipboard.writeText(draft ?? text).then(() => onToast('Markdown copiado.'), () => onToast('O navegador não deixou copiar.'))
  return (
    <aside className="code">
      <header>
        <h2>Markdown do arquivo</h2>
        <button onClick={copy}>Copiar</button>
        <button className="square" aria-label="Fechar Markdown" onClick={onClose}><Icon name="fechar" /></button>
      </header>
      <textarea spellCheck={false} aria-label="Markdown do arquivo" value={draft ?? text} onChange={(e) => change(e.target.value)}
        onBlur={() => { if (!invalid) setDraft(null); merge.current = false }} />
      {invalid && (
        <p className="notice">
          O editor não entendeu este código, então nada foi alterado no desenho nem no arquivo.{' '}
          <button className="link" onClick={() => { setDraft(null); setInvalid(false) }}>Voltar ao último válido</button>
        </p>
      )}
    </aside>
  )
}

import { ancestors, nodesIn } from './model.ts'
import type { Direction, FlowDoc, FlowNode, NodeType } from './model.ts'

export interface Pt { x: number; y: number }
export interface Size { w: number; h: number }
/** Retângulo com x,y no centro. */
export interface Box extends Pt, Size {}

export const FONT = '500 14px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
export const LINE = 20
const WRAP = 180
const GAP_Y = 64
const GAP_X = 48

const ctx = document.createElement('canvas').getContext('2d')!
ctx.font = FONT
const widthCache = new Map<string, number>()
function textWidth(s: string): number {
  let w = widthCache.get(s)
  if (w === undefined) {
    w = ctx.measureText(s).width
    if (widthCache.size > 5000) widthCache.clear()
    widthCache.set(s, w)
  }
  return w
}

export function wrapText(text: string): { lines: string[]; w: number; h: number } {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (let word of paragraph.split(' ')) {
      const joined = line ? `${line} ${word}` : word
      if (textWidth(joined) <= WRAP) {
        line = joined
        continue
      }
      if (line) lines.push(line)
      while (textWidth(word) > WRAP) {
        let n = word.length - 1
        while (n > 1 && textWidth(word.slice(0, n)) > WRAP) n--
        lines.push(word.slice(0, n))
        word = word.slice(n)
      }
      line = word
    }
    lines.push(line)
  }
  return { lines, w: Math.ceil(Math.max(...lines.map(textWidth))), h: lines.length * LINE }
}

export const SKEW = 18

export function nodeSize(type: NodeType, label: string): Size {
  const { w, h } = wrapText(label)
  switch (type) {
    case 'decisao': {
      const W = Math.max(150, w * 1.55 + 48)
      return { w: W, h: Math.max(84, (h + 6) / (1 - (w + 8) / W)) }
    }
    case 'conector': {
      const d = Math.max(56, Math.hypot(w, h) + 14)
      return { w: d, h: d }
    }
    case 'dados':
    case 'preparacao': return { w: Math.max(140, w + 68), h: Math.max(52, h + 28) }
    case 'subprocesso': return { w: Math.max(140, w + 60), h: Math.max(52, h + 28) }
    case 'banco': return { w: Math.max(120, w + 40), h: Math.max(76, h + 48) }
    default: return { w: Math.max(120, w + 40), h: Math.max(52, h + 28) }
  }
}

export function nodeBox(n: FlowNode): Box {
  return { x: n.x, y: n.y, ...nodeSize(n.type, n.label) }
}

/** Moldura do grupo, calculada pelos nós e grupos de dentro. null = nada posicionado ainda. */
export function groupBox(doc: FlowDoc, id: string): Box | null {
  const boxes = [
    ...doc.nodes.filter((n) => n.group === id && Number.isFinite(n.x)).map(nodeBox),
    ...doc.groups.filter((g) => g.parent === id).map((g) => groupBox(doc, g.id)).filter((b) => b !== null),
  ]
  if (!boxes.length) return null
  const title = wrapText(doc.groups.find((g) => g.id === id)!.label)
  const x1 = Math.min(...boxes.map((b) => b.x - b.w / 2)), x2 = Math.max(...boxes.map((b) => b.x + b.w / 2))
  const y1 = Math.min(...boxes.map((b) => b.y - b.h / 2)) - title.h - 20, y2 = Math.max(...boxes.map((b) => b.y + b.h / 2)) + 20
  return { x: (x1 + x2) / 2, y: (y1 + y2) / 2, w: Math.max(x2 - x1 + 40, title.w + 32), h: y2 - y1 }
}

/** Todas as molduras, das maiores para as menores: a de fora vem antes da de dentro. */
export function groupBoxes(doc: FlowDoc): { id: string; label: string; box: Box }[] {
  return doc.groups.flatMap((g) => {
    const box = groupBox(doc, g.id)
    return box ? [{ id: g.id, label: g.label, box }] : []
  }).sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h)
}

/** O grupo mais interno que contém o ponto. */
export function groupAt(doc: FlowDoc, p: Pt): string | undefined {
  return groupBoxes(doc).findLast(({ box: b }) => Math.abs(p.x - b.x) <= b.w / 2 && Math.abs(p.y - b.y) <= b.h / 2)?.id
}

/* ---------- setas ---------- */

/** Algum trecho (horizontal ou vertical) passa por cima de uma das caixas? */
function crosses(pts: Pt[], boxes: Box[]): boolean {
  return pts.slice(1).some((q, i) => {
    const p = pts[i]
    return boxes.some((b) =>
      Math.min(p.x, q.x) < b.x + b.w / 2 && Math.max(p.x, q.x) > b.x - b.w / 2 &&
      Math.min(p.y, q.y) < b.y + b.h / 2 && Math.max(p.y, q.y) > b.y - b.h / 2)
  })
}

/** Caminho da seta. Se o caminho direto passar por cima de outro nó, contorna pelo lado livre mais próximo. */
export function route(from: FlowNode, to: FlowNode, dir: Direction, nodes: FlowNode[]): Pt[] {
  const direct = directRoute(from, to, dir)
  const others = nodes.filter((n) => n.id !== from.id && n.id !== to.id).map(nodeBox)
  if (from.id === to.id || !crosses(direct, others)) return direct
  const a = nodeBox(from), b = nodeBox(to)
  const horizontal = dir === 'LR' || dir === 'RL'
  // t vira o desenho para que as duas direções usem a mesma conta, sempre como se fosse vertical
  const t = (p: Pt): Pt => (horizontal ? { x: p.y, y: p.x } : p)
  const box = (k: Box): Box => (horizontal ? { x: k.y, y: k.x, w: k.h, h: k.w } : k)
  const A = box(a), B = box(b)
  const s = B.y > A.y ? 1 : -1
  const end = B.y - (s * B.h) / 2
  if ((end - (A.y + (s * A.h) / 2)) * s < 24) return direct
  const sides = [A, ...others.map(box)].flatMap((k) => [k.x + k.w / 2 + 24, k.x - k.w / 2 - 24])
    .filter((x) => Math.abs(x - A.x) >= A.w / 2 + 12)
    .sort((x1, x2) => Math.abs(x1 - A.x) - Math.abs(x2 - A.x))
  for (const x of sides) {
    const way = [
      { x: A.x + (Math.sign(x - A.x) * A.w) / 2, y: A.y }, { x, y: A.y }, { x, y: end - s * 20 }, { x: B.x, y: end - s * 20 }, { x: B.x, y: end },
    ].map(t)
    if (!crosses(way, [...others, b])) return way
  }
  return direct
}

function directRoute(from: FlowNode, to: FlowNode, dir: Direction): Pt[] {
  const a = nodeBox(from)
  const b = nodeBox(to)
  const inset = (n: FlowNode) => (n.type === 'dados' ? SKEW / 2 : 0)
  const aL = a.x - a.w / 2 + inset(from), aR = a.x + a.w / 2 - inset(from)
  const aT = a.y - a.h / 2, aB = a.y + a.h / 2
  const bL = b.x - b.w / 2 + inset(to), bR = b.x + b.w / 2 - inset(to)
  const bT = b.y - b.h / 2, bB = b.y + b.h / 2

  if (from.id === to.id) {
    return [{ x: aR, y: a.y }, { x: aR + 32, y: a.y }, { x: aR + 32, y: aB + 28 }, { x: a.x, y: aB + 28 }, { x: a.x, y: aB }]
  }

  const below = bT >= aB + 12
  const above = bB <= aT - 12
  const right = bL >= aR + 12
  const left = bR <= aL - 12
  const horizontal = (): Pt[] => {
    const x1 = right ? aR : aL
    const x2 = right ? bL : bR
    if (Math.abs(a.y - b.y) < 1) return [{ x: x1, y: a.y }, { x: x2, y: b.y }]
    const m = (x1 + x2) / 2
    return [{ x: x1, y: a.y }, { x: m, y: a.y }, { x: m, y: b.y }, { x: x2, y: b.y }]
  }

  if ((dir === 'LR' && left) || (dir === 'RL' && right)) {
    // volta na horizontal: contorna por baixo, como a volta vertical contorna pelo lado
    const y = Math.max(aB, bB) + 40
    return [{ x: a.x, y: aB }, { x: a.x, y }, { x: b.x, y }, { x: b.x, y: bB }]
  }
  if ((dir === 'LR' || dir === 'RL') && (right || left)) return horizontal()
  if (below) {
    if (from.type === 'decisao' && (b.x > aR + 8 || b.x < aL - 8)) {
      return [{ x: b.x > a.x ? aR : aL, y: a.y }, { x: b.x, y: a.y }, { x: b.x, y: bT }]
    }
    if (Math.abs(a.x - b.x) < 1) return [{ x: a.x, y: aB }, { x: b.x, y: bT }]
    const m = aB + Math.min(28, (bT - aB) / 2)
    return [{ x: a.x, y: aB }, { x: a.x, y: m }, { x: b.x, y: m }, { x: b.x, y: bT }]
  }
  if (above) {
    // volta para cima: contorna pelo lado de fora, sem cruzar o que está no meio
    const byLeft = b.x > a.x + 1 || (Math.abs(a.x - b.x) <= 1 && from.type === 'decisao')
    const x = byLeft ? Math.min(aL, bL) - 40 : Math.max(aR, bR) + 40
    return [{ x: byLeft ? aL : aR, y: a.y }, { x, y: a.y }, { x, y: b.y }, { x: byLeft ? bL : bR, y: b.y }]
  }
  if (right || left) return horizontal()
  return [{ x: a.x, y: a.y }, { x: b.x, y: b.y }]
}

export function pathOf(pts: Pt[], radius = 8): string {
  let d = `M${pts[0].x} ${pts[0].y}`
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], a = pts[i - 1], b = pts[i + 1]
    const la = Math.hypot(a.x - p.x, a.y - p.y), lb = Math.hypot(b.x - p.x, b.y - p.y)
    const r = Math.min(radius, la / 2, lb / 2)
    if (r < 0.5) { d += `L${p.x} ${p.y}`; continue }
    d += `L${p.x + ((a.x - p.x) / la) * r} ${p.y + ((a.y - p.y) / la) * r}`
    d += `Q${p.x} ${p.y} ${p.x + ((b.x - p.x) / lb) * r} ${p.y + ((b.y - p.y) / lb) * r}`
  }
  const end = pts[pts.length - 1]
  return `${d}L${end.x} ${end.y}`
}

export function arrowHead(pts: Pt[]): string {
  const e = pts[pts.length - 1], p = pts[pts.length - 2]
  const l = Math.hypot(e.x - p.x, e.y - p.y) || 1
  const ux = (e.x - p.x) / l, uy = (e.y - p.y) / l
  const bx = e.x - ux * 9, by = e.y - uy * 9
  return `${e.x},${e.y} ${bx - uy * 4.5},${by + ux * 4.5} ${bx + uy * 4.5},${by - ux * 4.5}`
}

export function labelPoint(pts: Pt[]): Pt {
  const start = pts.length > 3 ? 1 : 0
  let best = { x: 0, y: 0 }
  let len = -1
  for (let i = start; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y)
    if (l > len) {
      len = l
      best = { x: (pts[i].x + pts[i + 1].x) / 2, y: (pts[i].y + pts[i + 1].y) / 2 }
    }
  }
  return best
}

/* ---------- posicionamento ---------- */

export const snap = (v: number) => Math.round(v / 8) * 8

function overlaps(box: Box, doc: FlowDoc, margin: number, frames: Box[]): boolean {
  const hit = (o: Box) =>
    Math.abs(o.x - box.x) < (o.w + box.w) / 2 + margin && Math.abs(o.y - box.y) < (o.h + box.h) / 2 + margin
  return (
    frames.some(hit) ||
    doc.nodes.some((n) => Number.isFinite(n.x) && hit(nodeBox(n))) ||
    doc.notes.some((k) => hit({ x: k.x + k.w / 2, y: k.y + k.h / 2, w: k.w, h: k.h }))
  )
}

/** Desloca o retângulo até achar lugar livre. `group` é o grupo onde ele vai ficar; os outros são evitados. */
export function freeSpot(doc: FlowDoc, box: Box, axis: 'x' | 'y' = 'x', group?: string): Pt {
  const p = { ...box }
  const own = ancestors(doc, group)
  const frames = groupBoxes(doc).filter((g) => !own.includes(g.id)).map((g) => g.box)
  for (let i = 0; i < 400 && overlaps(p, doc, 20, frames); i++) p[axis] += 24
  return { x: p.x, y: p.y }
}

export function placeChild(doc: FlowDoc, parent: FlowNode, type: NodeType): Pt {
  const size = nodeSize(type, '')
  const p = nodeBox(parent)
  const children = doc.edges
    .filter((e) => e.from === parent.id && e.to !== parent.id)
    .map((e) => doc.nodes.find((n) => n.id === e.to)!)
  if (doc.direction === 'LR' || doc.direction === 'RL') {
    const s = doc.direction === 'LR' ? 1 : -1
    return freeSpot(doc, { ...size, x: p.x + s * (p.w / 2 + 72 + size.w / 2), y: p.y }, 'y', parent.group)
  }
  const y = p.y + p.h / 2 + GAP_Y + size.h / 2
  // a segunda saída de uma condição vai para o lado
  const x = children.length && parent.type === 'decisao' ? p.x + p.w / 2 + 40 + size.w / 2 : p.x
  return freeSpot(doc, { ...size, x, y }, 'x', parent.group)
}

/** Posiciona itens em camadas seguindo as setas. Devolve o centro de cada um. */
function layered(items: ({ id: string } & Size)[], links: { from: string; to: string }[], dir: Direction): Map<string, Pt> {
  const horizontal = dir === 'LR' || dir === 'RL'
  const flip = dir === 'RL' || dir === 'BT' ? -1 : 1
  const ids = items.map((n) => n.id)
  const size = new Map(items.map((s) => [s.id, horizontal ? { w: s.h, h: s.w } : s]))
  const out = new Map<string, string[]>(ids.map((id) => [id, []]))
  const into = new Map<string, string[]>(ids.map((id) => [id, []]))
  for (const e of links) out.get(e.from)!.push(e.to)

  // busca em profundidade iterativa: ignora setas que fecham ciclo e gera a ordem topológica
  const state = new Map<string, 1 | 2>()
  const order: string[] = []
  const targets = new Set(links.map((e) => e.to))
  for (const root of [...ids.filter((id) => !targets.has(id)), ...ids]) {
    if (state.has(root)) continue
    const stack: [string, number][] = [[root, 0]]
    state.set(root, 1)
    while (stack.length) {
      const top = stack[stack.length - 1]
      const next = out.get(top[0])![top[1]++]
      if (next === undefined) {
        state.set(top[0], 2)
        order.unshift(top[0])
        stack.pop()
      } else if (state.get(next) !== 1) {
        into.get(next)!.push(top[0])
        if (!state.has(next)) {
          state.set(next, 1)
          stack.push([next, 0])
        }
      }
    }
  }

  const rank = new Map<string, number>()
  for (const id of order) rank.set(id, Math.max(-1, ...into.get(id)!.map((p) => rank.get(p)!)) + 1)
  const layers: string[][] = []
  for (const id of ids) (layers[rank.get(id)!] ??= []).push(id)

  const forward = new Map<string, string[]>(ids.map((id) => [id, []]))
  for (const [id, parents] of into) for (const p of parents) forward.get(p)!.push(id)

  const x = new Map<string, number>()
  const spread = (layer: string[], want: (id: string) => number) => {
    const wanted = new Map(layer.map((id) => [id, want(id)]))
    layer.sort((a, b) => wanted.get(a)! - wanted.get(b)!)
    let edge = -Infinity
    let drift = 0
    for (const id of layer) {
      const w = size.get(id)!.w
      const cx = Math.max(wanted.get(id)!, edge + GAP_X + w / 2)
      x.set(id, cx)
      drift += wanted.get(id)! - cx
      edge = cx + w / 2
    }
    for (const id of layer) x.set(id, x.get(id)! + drift / layer.length)
  }
  layers.forEach((layer) => spread(layer, (id) => layer.indexOf(id)))
  const mean = (id: string, near: string[]) => near.length ? near.reduce((s, k) => s + x.get(k)!, 0) / near.length : x.get(id)!
  for (let i = 0; i < 8; i++) {
    for (const layer of layers) spread(layer, (id) => mean(id, into.get(id)!))
    for (const layer of [...layers].reverse()) spread(layer, (id) => mean(id, forward.get(id)!))
  }

  const y = new Map<string, number>()
  let top = 0
  for (const layer of layers) {
    const h = Math.max(...layer.map((id) => size.get(id)!.h))
    for (const id of layer) y.set(id, flip * (top + h / 2))
    top += h + GAP_Y
  }

  return new Map(ids.map((id) => [id, horizontal ? { x: y.get(id)!, y: x.get(id)! } : { x: x.get(id)!, y: y.get(id)! }]))
}

/** Organiza tudo em camadas. Cada grupo é organizado por dentro e depois entra no nível de cima como um bloco só. */
export function autoLayout(doc: FlowDoc): FlowDoc {
  if (!doc.nodes.length) return doc
  const horizontal = doc.direction === 'LR' || doc.direction === 'RL'
  const parentOf = new Map([...doc.groups.map((g) => [g.id, g.parent] as const), ...doc.nodes.map((n) => [n.id, n.group] as const)])
  const pos = new Map<string, Pt>()

  const place = (scope: string | undefined) => {
    const groups = doc.groups.filter((g) => g.parent === scope)
    groups.forEach((g) => place(g.id))
    const placed = { ...doc, nodes: doc.nodes.filter((n) => pos.has(n.id)).map((n) => ({ ...n, ...pos.get(n.id)! })) }
    const frames = new Map(groups.map((g) => [g.id, groupBox(placed, g.id)!]))
    /** Quem representa o item neste nível: ele mesmo ou o grupo que o contém. */
    const lift = (id: string) => {
      let at: string | undefined = id
      while (at !== undefined && parentOf.get(at) !== scope) at = parentOf.get(at)
      return at
    }
    const links = doc.edges.flatMap((e) => {
      const from = lift(e.from), to = lift(e.to)
      return from !== undefined && to !== undefined && from !== to ? [{ from, to }] : []
    })
    const nodes = doc.nodes.filter((n) => n.group === scope)
    const at = layered([
      ...nodes.map((n) => ({ id: n.id, ...nodeSize(n.type, n.label) })),
      ...groups.map((g) => ({ id: g.id, w: frames.get(g.id)!.w, h: frames.get(g.id)!.h })),
    ], links, doc.direction)
    for (const n of nodes) pos.set(n.id, at.get(n.id)!)
    for (const [id, frame] of frames) {
      const to = at.get(id)!
      for (const n of nodesIn(doc, [`g:${id}`])) {
        const p = pos.get(n)!
        pos.set(n, { x: p.x + to.x - frame.x, y: p.y + to.y - frame.y })
      }
    }
  }
  place(undefined)

  // o primeiro nó fica onde estava, para a tela não "pular"
  const first = doc.nodes[0]
  const origin = pos.get(first.id)!
  const dx = (Number.isFinite(first.x) ? first.x : 0) - origin.x
  const dy = (Number.isFinite(first.y) ? first.y : 0) - origin.y
  let next: FlowDoc = {
    ...doc,
    nodes: doc.nodes.map((n) => {
      const p = pos.get(n.id)!
      return { ...n, x: Math.round(p.x + dx), y: Math.round(p.y + dy) }
    }),
    notes: [],
  }
  // nota que ficou debaixo de um nó vai para o lado livre
  for (const k of doc.notes) {
    const p = freeSpot(next, { x: k.x + k.w / 2, y: k.y + k.h / 2, w: k.w, h: k.h }, horizontal ? 'y' : 'x')
    next = { ...next, notes: [...next.notes, { ...k, x: p.x - k.w / 2, y: p.y - k.h / 2 }] }
  }
  return next
}

/** Dá posição a nós que vieram do arquivo sem coordenada. */
export function fillPositions(doc: FlowDoc): FlowDoc {
  const missing = doc.nodes.filter((n) => !Number.isFinite(n.x))
  if (!missing.length) return doc
  if (missing.length === doc.nodes.length) return autoLayout(doc)
  let next = doc
  for (const n of missing) {
    const link = next.edges.find((e) => e.to === n.id && Number.isFinite(next.nodes.find((k) => k.id === e.from)!.x))
    const parent = next.nodes.find((k) => (link ? k.id === link.from : Number.isFinite(k.x)))!
    const p = nodeBox(parent)
    const s = nodeSize(n.type, n.label)
    const spot = freeSpot(next, { ...s, x: p.x, y: p.y + p.h / 2 + GAP_Y + s.h / 2 }, 'x', n.group)
    next = { ...next, nodes: next.nodes.map((k) => (k.id === n.id ? { ...k, ...spot } : k)) }
  }
  return next
}

export function bounds(doc: FlowDoc): { x: number; y: number; w: number; h: number } | null {
  const rects = [
    ...[...doc.nodes.map(nodeBox), ...groupBoxes(doc).map((g) => g.box)].map((b) => [b.x - b.w / 2, b.y - b.h / 2, b.x + b.w / 2, b.y + b.h / 2]),
    ...doc.notes.map((k) => [k.x, k.y, k.x + k.w, k.y + k.h]),
  ]
  if (!rects.length) return null
  const x = Math.min(...rects.map((r) => r[0])), y = Math.min(...rects.map((r) => r[1]))
  return { x, y, w: Math.max(...rects.map((r) => r[2])) - x, h: Math.max(...rects.map((r) => r[3])) - y }
}

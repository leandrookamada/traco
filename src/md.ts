import { ancestors, nextId, NODE_TYPES, usedIds } from './model.ts'
import type { Direction, FlowDoc, FlowEdge, FlowGroup, FlowNode, NodeType, StickyNote } from './model.ts'

/*
 * Formato do arquivo:
 *   - fluxograma num bloco ```mermaid (abre no GitHub, Obsidian, VS Code...)
 *   - posições em comentários Mermaid:  %% @pos n1 120 80
 *   - notas do quadro no fim, entre comentários HTML:  <!-- nota nota1 x=.. y=.. w=.. h=.. -->
 */

const FENCE = /^([\s\S]*?)^```mermaid[ \t]*\n([\s\S]*?)^```[ \t]*$\n?([\s\S]*)$/m
const HEADER = /^(?:flowchart|graph)(?:\s+(TB|TD|BT|RL|LR))?\s*;?$/
const NOTE = /<!-- nota (\S+) x=(-?[\d.]+) y=(-?[\d.]+) w=([\d.]+) h=([\d.]+) -->\n([\s\S]*?)\n<!-- \/nota -->\n*/g

export function newFlowText(title: string): string {
  return `# ${title}\n\n\`\`\`mermaid\nflowchart TD\n\`\`\`\n`
}

export function looksLikeFlow(text: string): boolean {
  return /^```mermaid[ \t]*\r?\n(?:\s*%%.*\r?\n|\s*\r?\n)*\s*(?:flowchart|graph)\b/m.test(text)
}

export function encodeLabel(label: string): string {
  const clean = label.trim()
  if (!clean) return ' '
  return clean
    .replace(/[<>"`]|[#&](?=#?\w+;)/g, (c) =>
      ({ '<': '#lt;', '>': '#gt;', '"': '#quot;', '`': '#96;', '#': '#35;', '&': '#amp;' })[c]!)
    // "1. texto" e "- texto" seriam lidos como lista pelo Mermaid
    .replace(/^(\s*\d+)([.)])(?=\s)/gm, (_, n: string, c: string) => `${n}#${c.charCodeAt(0)};`)
    .replace(/^(\s*)([-*+])(?=\s)/gm, (_, s: string, c: string) => `${s}#${c.charCodeAt(0)};`)
    .replace(/\n/g, '<br/>')
}

const ENTITIES: Record<string, string> = { quot: '"', lt: '<', gt: '>', amp: '&' }

export function decodeLabel(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/#(\w+);/g, (all, name: string) => {
      if (ENTITIES[name]) return ENTITIES[name]
      const code = /^\d+$/.test(name) ? Number(name) : NaN
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all
    })
    .trim()
}

const SHAPES = [...NODE_TYPES, { type: 'inicio' as NodeType, open: '(', close: ')' }]
  .sort((a, b) => b.open.length - a.open.length)

/** Lê uma linha como `A["x"] -->|"y"| B & C`. Devolve false se houver algo que o editor não entende. `seen` recebe os nós citados. */
function parseStatement(line: string, nodes: Map<string, FlowNode>, edges: FlowEdge[], seen?: Set<string>): boolean {
  let rest = line

  const readNode = (): string | null => {
    const m = /^[\p{L}\p{N}_]+(?:-[\p{L}\p{N}_]+)*/u.exec(rest)
    if (!m) return null
    const id = m[0]
    rest = rest.slice(id.length)
    seen?.add(id)
    const shape = SHAPES.find((s) => rest.startsWith(s.open))
    let node = nodes.get(id)
    if (!node) {
      node = { id, type: 'processo', label: id, x: NaN, y: NaN }
      nodes.set(id, node)
    }
    if (shape) {
      const body = rest.slice(shape.open.length)
      const quoted = /^\s*"([^"]*)"\s*/.exec(body)
      let label: string
      let after: string
      if (quoted) {
        label = quoted[1]
        after = body.slice(quoted[0].length)
        if (label.startsWith('`') || !after.startsWith(shape.close)) return null
      } else {
        const end = body.indexOf(shape.close)
        if (end < 0) return null
        label = body.slice(0, end)
        after = body.slice(end)
        if (/["()[\]{}]/.test(label) || /^[/\\]|[/\\]$/.test(label)) return null
      }
      rest = after.slice(shape.close.length)
      node.type = shape.type
      node.label = decodeLabel(label)
    }
    return id
  }

  const readGroup = (): string[] | null => {
    const ids: string[] = []
    for (;;) {
      const id = readNode()
      if (!id) return null
      ids.push(id)
      const amp = /^\s*&\s*/.exec(rest)
      if (!amp) return ids
      rest = rest.slice(amp[0].length)
    }
  }

  const readEdge = (): { op: string; label: string } | null => {
    let m = /^\s*(-->|---|-\.->|-\.-|==>|===)(?![-=.>])\s*(?:\|\s*(?:"([^"]*)"|([^|"]*))\s*\|)?\s*/.exec(rest)
    if (m) {
      rest = rest.slice(m[0].length)
      return { op: m[1], label: decodeLabel(m[2] ?? m[3] ?? '') }
    }
    m = /^\s*(?:--\s+("[^"]*"|[^-|>"]+?)\s+(-->|---)|-\.\s+("[^"]*"|[^.|>"]+?)\s+(\.->|\.-)|==\s+("[^"]*"|[^=|>"]+?)\s+(==>|===))(?![-=.>])\s*/.exec(rest)
    if (!m) return null
    rest = rest.slice(m[0].length)
    const op = m[2] ?? (m[4] ? '-' + m[4] : m[6])
    return { op, label: decodeLabel((m[1] ?? m[3] ?? m[5]).replace(/^"|"$/g, '')) }
  }

  let left = readGroup()
  if (!left) return false
  while (rest.trim()) {
    const edge = readEdge()
    if (!edge) return false
    const right = readGroup()
    if (!right) return false
    for (const from of left) for (const to of right) edges.push({ id: `e${edges.length + 1}`, from, to, ...edge })
    left = right
  }
  return true
}

/** Lê o que vem depois de `subgraph`: `id["Título"]`, `id` ou só um título. */
function parseGroup(body: string): { id?: string; label: string } | null {
  const named = /^([\p{L}\p{N}_-]+)\s*\[(.*)\]$/u.exec(body)
  const raw = (named ? named[2] : body).trim()
  const quoted = /^"([^"]*)"$/.exec(raw)
  if (quoted ? quoted[1].startsWith('`') : /["()[\]{}]/.test(raw)) return null
  const id = named?.[1] ?? (/^[\p{L}\p{N}_-]+$/u.test(body) ? body : undefined)
  return { id, label: decodeLabel(quoted?.[1] ?? raw) }
}

/** Devolve null quando o arquivo não tem fluxograma ou usa recursos que seriam perdidos ao regravar. */
export function parseFlow(source: string): FlowDoc | null {
  const m = FENCE.exec(source.replace(/\r\n?/g, '\n'))
  if (!m) return null
  const [, before, code, tail] = m

  let direction: Direction | null = null
  const nodes = new Map<string, FlowNode>()
  const edges: FlowEdge[] = []
  const extra: string[] = []
  const groups: FlowGroup[] = []
  const inside: { group: FlowGroup; seen: Set<string> }[] = []
  const words = code.match(/[\p{L}\p{N}_-]+/gu) ?? []
  const positions = new Map<string, [number, number]>()

  for (const raw of code.split('\n')) {
    const line = raw.trim().replace(/;$/, (c, _: number, s: string) => (/#\w+;$/.test(s) ? c : ''))
    if (!line) continue
    const pos = /^%% @pos (\S+) (-?[\d.]+) (-?[\d.]+)$/.exec(line)
    if (pos) positions.set(pos[1], [Number(pos[2]), Number(pos[3])])
    else if (line.startsWith('%%')) extra.push(line)
    else if (!direction) {
      const h = HEADER.exec(line)
      if (!h) return null
      direction = (h[1] as Direction | undefined) ?? 'TD'
    } else if (/^(style|classDef|class|linkStyle|click)\s/.test(line)) extra.push(line)
    else if (/^subgraph(\s|$)/.test(line)) {
      const g = parseGroup(line.slice(8).trim())
      if (!g) return null
      const id = g.id ?? nextId('g', [...words, ...groups.map((x) => x.id)])
      if (groups.some((x) => x.id === id)) return null
      const group: FlowGroup = { id, label: g.label, parent: inside.at(-1)?.group.id }
      groups.push(group)
      inside.push({ group, seen: new Set() })
    } else if (line === 'end') {
      const done = inside.pop()
      if (!done) return null
      // como no Mermaid, o nó fica no primeiro grupo que se fecha depois de citá-lo
      for (const id of done.seen) nodes.get(id)!.group ??= done.group.id
    } else if (/^(end|direction)\b/.test(line)) {
      const d = /^direction\s+(TB|TD|BT|RL|LR)$/.exec(line)
      if (!d || !inside.length) return null
      inside.at(-1)!.group.direction = d[1] as Direction
    } else if (!parseStatement(line, nodes, edges, inside.at(-1)?.seen)) return null
  }
  if (!direction || inside.length) return null

  for (const [id, [x, y]] of positions) {
    const node = nodes.get(id)
    if (node) Object.assign(node, { x, y })
  }

  const notes: StickyNote[] = []
  const after = tail
    .replace(/^## Notas\n+(?=<!-- nota )/m, '')
    .replace(NOTE, (_, id: string, x, y, w, h, text: string) => {
      notes.push({ id, x: +x, y: +y, w: +w, h: +h, text: text.replace(/<!-- \\\/nota/g, '<!-- /nota') })
      return ''
    })
    .trim()

  const doc: FlowDoc = { direction, nodes: [...nodes.values()], edges, groups, notes, extra, before, after }
  // o quadro não desenha setas ligadas a um grupo nem grupos vazios
  const filled = new Set(doc.nodes.flatMap((n) => ancestors(doc, n.group)))
  return groups.some((g) => nodes.has(g.id) || !filled.has(g.id)) ? null : doc
}

/** Linhas extras de `before` sem os nós e setas que já não existem em `after`. linkStyle usa o índice da seta, então é renumerado. */
export function pruneExtra(before: FlowDoc, after: FlowDoc): string[] {
  const had = new Set(usedIds(before))
  const has = new Set(usedIds(after))
  const edgeAt = new Map(after.edges.map((e, i) => [e.id, String(i)]))
  return before.extra.flatMap((line) => {
    const m = /^(style|class|click|linkStyle)\s+([^\s,]+(?:\s*,\s*[^\s,]+)*)(\s.*)$/.exec(line)
    if (!m) return [line]
    const targets = m[2].split(/\s*,\s*/).flatMap((t) => {
      if (m[1] !== 'linkStyle') return had.has(t) && !has.has(t) ? [] : [t]
      const edge = before.edges[Number(t)]
      return edge ? edgeAt.get(edge.id) ?? [] : [t]
    })
    return targets.length ? [`${m[1]} ${targets.join(',')}${m[3]}`] : []
  })
}

export function serializeFlow(doc: FlowDoc): string {
  const n = (v: number) => String(Math.round(v))
  const shapes = (group: string | undefined): string[] => [
    ...doc.nodes.filter((node) => node.group === group).map((node) => {
      const s = NODE_TYPES.find((t) => t.type === node.type)!
      return `${node.id}${s.open}"${encodeLabel(node.label)}"${s.close}`
    }),
    ...doc.groups.filter((g) => g.parent === group).flatMap((g) => [
      `subgraph ${g.id}["${encodeLabel(g.label)}"]`,
      ...[...(g.direction ? [`direction ${g.direction}`] : []), ...shapes(g.id)].map((l) => `    ${l}`),
      'end',
    ]),
  ]
  const blocks: string[][] = [
    shapes(undefined),
    doc.edges.map((e) => `${e.from} ${e.op}${e.label.trim() ? `|"${encodeLabel(e.label)}"|` : ''} ${e.to}`),
    doc.extra,
    doc.nodes.filter((node) => Number.isFinite(node.x)).map((node) => `%% @pos ${node.id} ${n(node.x)} ${n(node.y)}`),
  ]
  const body = blocks
    .filter((b) => b.length)
    .map((b) => b.map((l) => `    ${l}\n`).join(''))
    .join('\n')

  let out = `${doc.before}\`\`\`mermaid\nflowchart ${doc.direction}\n${body}\`\`\`\n`
  if (doc.after) out += `\n${doc.after}\n`
  if (doc.notes.length) {
    out += '\n## Notas\n'
    for (const k of doc.notes) {
      const text = k.text.replace(/<!-- \/nota/g, '<!-- \\/nota')
      out += `\n<!-- nota ${k.id} x=${n(k.x)} y=${n(k.y)} w=${n(k.w)} h=${n(k.h)} -->\n${text}\n<!-- /nota -->\n`
    }
  }
  return out
}

export type NodeType =
  | 'inicio' | 'processo' | 'decisao' | 'dados' | 'banco' | 'subprocesso' | 'preparacao' | 'conector'

export type Direction = 'TD' | 'TB' | 'BT' | 'LR' | 'RL'

/** x e y são o CENTRO do nó. NaN = arquivo sem posição gravada. */
export interface FlowNode { id: string; type: NodeType; label: string; x: number; y: number; group?: string }
export interface FlowEdge { id: string; from: string; to: string; label: string; op: string }
/** O tamanho não é gravado: vem dos nós que estão dentro. `direction` só é mantida no arquivo. */
export interface FlowGroup { id: string; label: string; parent?: string; direction?: Direction }
/** x e y são o canto superior esquerdo da nota. */
export interface StickyNote { id: string; text: string; x: number; y: number; w: number; h: number }

export interface FlowDoc {
  direction: Direction
  nodes: FlowNode[]
  edges: FlowEdge[]
  groups: FlowGroup[]
  notes: StickyNote[]
  /** Linhas Mermaid que o editor não desenha (style, classDef, comentários), mantidas ao salvar. */
  extra: string[]
  /** Markdown antes e depois do bloco Mermaid, também mantido. */
  before: string
  after: string
}

export const NODE_TYPES: { type: NodeType; name: string; open: string; close: string }[] = [
  { type: 'inicio', name: 'Início / Fim', open: '([', close: '])' },
  { type: 'processo', name: 'Processo', open: '[', close: ']' },
  { type: 'decisao', name: 'Condição', open: '{', close: '}' },
  { type: 'dados', name: 'Entrada / Saída', open: '[/', close: '/]' },
  { type: 'banco', name: 'Banco de dados', open: '[(', close: ')]' },
  { type: 'subprocesso', name: 'Subprocesso', open: '[[', close: ']]' },
  { type: 'preparacao', name: 'Preparação', open: '{{', close: '}}' },
  { type: 'conector', name: 'Conector', open: '((', close: '))' },
]

/** O grupo e todos os que o contêm, de dentro para fora. */
export function ancestors(doc: FlowDoc, group: string | undefined): string[] {
  const chain: string[] = []
  for (let id = group; id !== undefined; id = doc.groups.find((g) => g.id === id)?.parent) chain.push(id)
  return chain
}

/** Grupos selecionados ("g:id") e os que estão dentro deles. */
export function groupsIn(doc: FlowDoc, sel: string[]): Set<string> {
  return new Set(doc.groups.filter((g) => ancestors(doc, g.id).some((a) => sel.includes(`g:${a}`))).map((g) => g.id))
}

/** Nós selecionados, direto ou por estarem num grupo selecionado. */
export function nodesIn(doc: FlowDoc, sel: string[]): Set<string> {
  const groups = groupsIn(doc, sel)
  return new Set(doc.nodes.filter((n) => sel.includes(`n:${n.id}`) || (n.group !== undefined && groups.has(n.group))).map((n) => n.id))
}

/** Tira os grupos que ficaram sem nenhum nó. */
export function dropEmptyGroups(doc: FlowDoc): FlowDoc {
  const used = new Set(doc.nodes.flatMap((n) => ancestors(doc, n.group)))
  return { ...doc, groups: doc.groups.filter((g) => used.has(g.id)) }
}

/** Nós e grupos dividem os mesmos ids no Mermaid. */
export const usedIds = (doc: FlowDoc) => [...doc.nodes, ...doc.groups].map((x) => x.id)

/** Só o que está selecionado e as setas internas. Com `stay`, o que estava num grupo não selecionado continua apontando para ele. */
export function pick(doc: FlowDoc, sel: string[], stay = false): FlowDoc {
  const ids = nodesIn(doc, sel)
  const groups = groupsIn(doc, sel)
  const home = (id: string | undefined) => (stay || (id !== undefined && groups.has(id)) ? id : undefined)
  return {
    direction: doc.direction,
    nodes: doc.nodes.filter((n) => ids.has(n.id)).map((n) => ({ ...n, group: home(n.group) })),
    edges: doc.edges.filter((e) => ids.has(e.from) && ids.has(e.to)),
    groups: doc.groups.filter((g) => groups.has(g.id)).map((g) => ({ ...g, parent: home(g.parent) })),
    notes: doc.notes.filter((k) => sel.includes(`k:${k.id}`)), extra: [], before: '', after: '',
  }
}

/** Junta `part` ao documento com ids novos, deslocada. Devolve também a seleção do que entrou. */
export function insert(doc: FlowDoc, part: FlowDoc, dx: number, dy: number): { doc: FlowDoc; sel: string[] } {
  const next = { ...doc, nodes: [...doc.nodes], edges: [...doc.edges], groups: [...doc.groups], notes: [...doc.notes] }
  const groups = new Map<string, string>()
  const home = (id: string | undefined) => (id === undefined ? undefined : groups.get(id) ?? id)
  const ids = new Map<string, string>()
  const sel: string[] = []
  const taken = usedIds(doc)
  for (const g of part.groups) {
    const id = nextId('g', taken)
    taken.push(id)
    groups.set(g.id, id)
    sel.push(`g:${id}`)
  }
  for (const g of part.groups) next.groups.push({ ...g, id: groups.get(g.id)!, parent: home(g.parent) })
  for (const n of part.nodes) {
    const id = nextId('n', taken)
    taken.push(id)
    ids.set(n.id, id)
    sel.push(`n:${id}`)
    next.nodes.push({ ...n, id, group: home(n.group), x: n.x + dx, y: n.y + dy })
  }
  for (const e of part.edges) next.edges.push({ ...e, id: nextId('e', next.edges.map((x) => x.id)), from: ids.get(e.from)!, to: ids.get(e.to)! })
  for (const k of part.notes) {
    const id = nextId('nota', next.notes.map((x) => x.id))
    sel.push(`k:${id}`)
    next.notes.push({ ...k, id, x: k.x + dx, y: k.y + dy })
  }
  return { doc: next, sel }
}

export function nextId(prefix: string, used: Iterable<string>): string {
  const set = new Set(used)
  let i = 1
  while (set.has(prefix + i)) i++
  return prefix + i
}

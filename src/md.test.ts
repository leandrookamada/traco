import assert from 'node:assert/strict'
import { test } from 'node:test'
import { looksLikeFlow, newFlowText, parseFlow, pruneExtra, serializeFlow } from './md.ts'
import { dropEmptyGroups, insert, NODE_TYPES, pick } from './model.ts'

const flow = (body: string, tail = '') => `# T\n\n\`\`\`mermaid\nflowchart TD\n${body}\n\`\`\`\n${tail}`

test('arquivo novo é um fluxograma vazio', () => {
  const text = newFlowText('Teste')
  assert.ok(looksLikeFlow(text))
  assert.equal(serializeFlow(parseFlow(text)!), text)
})

test('ida e volta preserva formas, textos difíceis, posições e notas', () => {
  const labels = ['Olá "mundo"', 'a < b > c', '1. item\n- outro', '#quot; e #35;', 'R&D &amp; x', '`código`', '', 'a]) | b; {x}']
  const doc = parseFlow(newFlowText('T'))!
  doc.nodes = NODE_TYPES.map((t, i) => ({ id: `n${i + 1}`, type: t.type, label: labels[i], x: i * 10, y: -i * 5 }))
  doc.edges = [
    { id: 'e1', from: 'n1', to: 'n2', label: 'Sim | "já";', op: '-->' },
    { id: 'e2', from: 'n2', to: 'n1', label: '', op: '-.->' },
  ]
  doc.notes = [
    { id: 'nota1', text: '## Oi\n\n```mermaid\nflowchart\n```\n<!-- /nota -->', x: -5, y: 3, w: 200, h: 100 },
    { id: 'nota2', text: '', x: 1, y: 2, w: 200, h: 100 },
  ]
  doc.after = 'Texto livre'
  const text = serializeFlow(doc)
  const back = parseFlow(text)!
  assert.deepEqual(JSON.parse(JSON.stringify(back)), JSON.parse(JSON.stringify(doc)))
  assert.equal(serializeFlow(back), text)
})

test('lê Mermaid escrito à mão', () => {
  const d = parseFlow(flow('  A[Começo] --> B{Ok?} -->|sim| C & D;\n  B -- não --> A\n  C -. talvez .-> D\n  style A fill:#fff', 'fim\n'))!
  assert.deepEqual(d.edges.map((e) => [e.from, e.op, e.to, e.label]), [
    ['A', '-->', 'B', ''], ['B', '-->', 'C', 'sim'], ['B', '-->', 'D', 'sim'], ['B', '-->', 'A', 'não'], ['C', '-.->', 'D', 'talvez'],
  ])
  assert.equal(d.nodes[1].type, 'decisao')
  assert.ok(Number.isNaN(d.nodes[0].x))
  assert.deepEqual(d.extra, ['style A fill:#fff'])
  assert.equal(d.after, 'fim')
})

test('apagar nós e setas limpa os estilos que apontavam para eles', () => {
  const d = parseFlow(flow([
    'A --> B', 'B --> C', 'A --> C', 'style A fill:#fff,stroke:#000', 'style B fill:#f00', 'class A, B destaque', 'classDef destaque fill:#ff0',
    'click B "https://x.y"', 'linkStyle 0,2 stroke:red', 'linkStyle 1 stroke:blue', 'linkStyle default stroke:gray', '%% style B',
  ].join('\n')))!
  const next = { ...d, nodes: d.nodes.filter((n) => n.id !== 'B'), edges: d.edges.filter((e) => e.from !== 'B' && e.to !== 'B') }
  assert.deepEqual(pruneExtra(d, next), [
    'style A fill:#fff,stroke:#000', 'class A destaque', 'classDef destaque fill:#ff0', 'linkStyle 0 stroke:red', 'linkStyle default stroke:gray', '%% style B',
  ])
  assert.deepEqual(pruneExtra(d, d), d.extra.map((l) => l.replace('A, B', 'A,B')))
})

test('copiar e colar em outro fluxograma troca os ids e mantém só as setas internas', () => {
  const from = parseFlow(flow('n1["Um"] -->|"x"| n2["Dois"]\nn2 --> n3["Três"]\n%% @pos n1 0 0\n%% @pos n2 0 100\n%% @pos n3 0 200'))!
  from.notes.push({ id: 'nota1', text: 'oi', x: 5, y: 5, w: 200, h: 100 })
  const part = parseFlow(serializeFlow(pick(from, ['n:n1', 'n:n2', 'k:nota1'])))!
  const to = parseFlow(flow('n1["Outro"] --> n1', '\nTexto'))!
  const { doc, sel } = insert(to, part, 10, 20)
  assert.deepEqual(sel, ['n:n2', 'n:n3', 'k:nota1'])
  assert.deepEqual(doc.nodes.slice(1).map((n) => [n.id, n.label, n.x, n.y]), [['n2', 'Um', 10, 20], ['n3', 'Dois', 10, 120]])
  assert.deepEqual(doc.edges.map((e) => [e.id, e.from, e.to, e.label]), [['e1', 'n1', 'n1', ''], ['e2', 'n2', 'n3', 'x']])
  assert.deepEqual([doc.notes[0].x, doc.after, to.nodes.length], [15, 'Texto', 1])
})

test('grupos: lê as variações do Mermaid e preserva aninhamento e títulos', () => {
  const d = parseFlow(flow('subgraph um [Título "A"]\nA\nend'))
  assert.equal(d, null)
  const doc = parseFlow(flow([
    'Fora --> A', 'subgraph ext["Vendas #quot;BR#quot;"]', 'direction LR', 'A --> B', 'subgraph dentro', 'C', 'end', 'end',
    'subgraph Só um título', 'B --> D', 'end', 'style ext fill:#eee',
  ].join('\n')))!
  assert.deepEqual(doc.groups.map((g) => [g.id, g.label, g.parent, g.direction]), [
    ['ext', 'Vendas "BR"', undefined, 'LR'], ['dentro', 'dentro', 'ext', undefined], ['g1', 'Só um título', undefined, undefined],
  ])
  assert.deepEqual(Object.fromEntries(doc.nodes.map((n) => [n.id, n.group])), { Fora: undefined, A: 'ext', B: 'ext', C: 'dentro', D: 'g1' })
  const text = serializeFlow(doc)
  const back = parseFlow(text)!
  assert.equal(serializeFlow(back), text)
  assert.deepEqual(back.groups, doc.groups)

  // copiar o grupo leva o que está dentro; copiar só um nó, não leva a moldura
  const all = insert(doc, pick(doc, ['g:ext']), 0, 0).doc
  assert.deepEqual(all.groups.slice(3).map((g) => [g.id, g.parent]), [['g2', undefined], ['g3', 'g2']])
  assert.deepEqual(all.nodes.slice(5).map((n) => n.group), ['g2', 'g2', 'g3'])
  assert.equal(pick(doc, ['n:C']).groups.length + (pick(doc, ['n:C']).nodes[0].group ? 1 : 0), 0)
  const left = dropEmptyGroups({ ...doc, nodes: doc.nodes.filter((n) => n.id !== 'D') })
  assert.deepEqual(left.groups.map((g) => g.id), ['ext', 'dentro'])
  assert.deepEqual(pruneExtra(doc, { ...doc, groups: [] }), [])
})

test('recusa o que não saberia regravar', () => {
  for (const body of ['subgraph X\nA-->B', 'A-->B\nend', 'subgraph X\nend', 'subgraph X\nA\nend\nB --> X', 'subgraph X\nA\nend\nsubgraph X\nB\nend', 'A[\\x\\]', 'A:::c --> B', 'A ----> B', 'A@{shape: doc}', 'A(((x)))'])
    assert.equal(parseFlow(flow(body)), null, body)
  assert.equal(parseFlow('```mermaid\nsequenceDiagram\n```\n'), null)
})

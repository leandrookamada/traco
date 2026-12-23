import { NODE_TYPES } from './model.ts'

export type Action =
  | (typeof NODE_TYPES)[number]['type']
  | 'nota' | 'ligar' | 'trocar' | 'agrupar' | 'desagrupar' | 'organizar' | 'direcao' | 'enquadrar' | 'imagem'
  | 'novoFluxo' | 'novaNota' | 'novaPasta' | 'tema' | 'codigo'

export const ACTIONS: { id: Action; name: string; group: 'Criar no quadro' | 'Editar o quadro' | 'Arquivos e tela'; combo: string }[] = [
  { id: 'inicio', name: 'Início / Fim', group: 'Criar no quadro', combo: 'Alt+KeyI' },
  { id: 'processo', name: 'Processo', group: 'Criar no quadro', combo: 'Alt+KeyP' },
  { id: 'decisao', name: 'Condição', group: 'Criar no quadro', combo: 'Alt+KeyC' },
  { id: 'dados', name: 'Entrada / Saída', group: 'Criar no quadro', combo: 'Alt+KeyS' },
  { id: 'banco', name: 'Banco de dados', group: 'Criar no quadro', combo: 'Alt+KeyB' },
  { id: 'subprocesso', name: 'Subprocesso', group: 'Criar no quadro', combo: 'Alt+KeyU' },
  { id: 'preparacao', name: 'Preparação', group: 'Criar no quadro', combo: 'Alt+KeyR' },
  { id: 'conector', name: 'Conector', group: 'Criar no quadro', combo: 'Alt+KeyO' },
  { id: 'nota', name: 'Nota no quadro', group: 'Criar no quadro', combo: 'Alt+KeyN' },
  { id: 'ligar', name: 'Ligar nós', group: 'Editar o quadro', combo: 'Alt+KeyL' },
  { id: 'trocar', name: 'Trocar a forma', group: 'Editar o quadro', combo: 'Alt+KeyX' },
  { id: 'agrupar', name: 'Agrupar', group: 'Editar o quadro', combo: 'Alt+KeyJ' },
  { id: 'desagrupar', name: 'Desagrupar / tirar do grupo', group: 'Editar o quadro', combo: 'Alt+KeyK' },
  { id: 'organizar', name: 'Organizar tudo', group: 'Editar o quadro', combo: 'Alt+KeyA' },
  { id: 'direcao', name: 'Vertical / horizontal', group: 'Editar o quadro', combo: 'Alt+KeyV' },
  { id: 'enquadrar', name: 'Ver tudo', group: 'Editar o quadro', combo: 'Alt+KeyZ' },
  { id: 'imagem', name: 'Baixar imagem PNG', group: 'Editar o quadro', combo: 'Alt+KeyG' },
  { id: 'novoFluxo', name: 'Novo fluxograma', group: 'Arquivos e tela', combo: 'Ctrl+Alt+KeyF' },
  { id: 'novaNota', name: 'Novo arquivo de notas', group: 'Arquivos e tela', combo: 'Ctrl+Alt+KeyN' },
  { id: 'novaPasta', name: 'Nova pasta', group: 'Arquivos e tela', combo: 'Ctrl+Alt+KeyP' },
  { id: 'tema', name: 'Fundo branco / preto', group: 'Arquivos e tela', combo: 'Alt+KeyT' },
  { id: 'codigo', name: 'Ver o Markdown', group: 'Arquivos e tela', combo: 'Alt+KeyM' },
]

export type Combos = Record<Action, string>
const KEY = 'traco.atalhos'
export const defaultCombos = (): Combos => Object.fromEntries(ACTIONS.map((a) => [a.id, a.combo])) as Combos

export function loadCombos(): Combos {
  const combos = defaultCombos()
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    for (const a of ACTIONS) if (typeof saved[a.id] === 'string') combos[a.id] = saved[a.id]
  } catch { /* preferências inválidas: usa o padrão */ }
  return combos
}
export const saveCombos = (c: Combos) => localStorage.setItem(KEY, JSON.stringify(c))

/** "Ctrl+Alt+KeyN". Usa a tecla física, então Option no Mac e teclado ABNT2 funcionam igual. */
export function comboOf(e: KeyboardEvent): string | null {
  if (/^(Control|Alt|Shift|Meta|OS)/.test(e.code) || !e.code) return null
  // AltGr digita caracteres (/, ?, °): nunca é atalho
  if (e.getModifierState('AltGraph')) return null
  return `${e.ctrlKey || e.metaKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey ? 'Shift+' : ''}${e.code}`
}

export const showCombo = (combo: string) => combo.replace(/Key|Digit/, '').replace(/Arrow/, '').split('+').join(' + ')

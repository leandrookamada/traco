import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ACTIONS, comboOf, defaultCombos, showCombo } from '../shortcuts.ts'
import type { Action, Combos } from '../shortcuts.ts'

function Modal({ onClose, className, children }: { onClose: () => void; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    return () => d.close()
  }, [])
  return <dialog ref={ref} className={className} onCancel={(e) => { e.preventDefault(); onClose() }}>{children}</dialog>
}

export interface Question {
  title: string
  message?: string
  confirm: string
  danger?: boolean
  /** Presente = pede um texto. */
  initial?: string
  validate?: (value: string) => Promise<string | null>
}

export function Ask({ q, onDone }: { q: Question; onDone: (value: string | null) => void }) {
  const [value, setValue] = useState(q.initial ?? '')
  const [error, setError] = useState<string | null>(null)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const v = value.trim()
    const problem = await q.validate?.(v)
    if (problem) setError(problem)
    else onDone(v)
  }
  return (
    <Modal onClose={() => onDone(null)}>
      <form onSubmit={submit}>
        <h2>{q.title}</h2>
        {q.message && <p>{q.message}</p>}
        {q.initial !== undefined && (
          <input autoFocus aria-label="Nome" value={value} onFocus={(e) => e.target.select()} aria-invalid={!!error}
            onChange={(e) => { setValue(e.target.value); setError(null) }} />
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <footer>
          <button type="button" onClick={() => onDone(null)}>Cancelar</button>
          <button className={q.danger ? 'danger' : 'primary'}>{q.confirm}</button>
        </footer>
      </form>
    </Modal>
  )
}

const FIXED = [
  ['Enter ou F2', 'Editar o texto do item selecionado'],
  ['Shift + Enter', 'Quebrar linha dentro do nó'],
  ['Setas', 'Ir para o nó vizinho'],
  ['Shift + setas', 'Mover o item'],
  ['Esc', 'Desfazer o nó recém-criado, ainda sem texto, ou tirar a seleção'],
  ['Delete', 'Apagar'],
  ['Botão direito no nó ou na seleção', 'Abrir o menu para apagar'],
  ['Ctrl + Z / Ctrl + Shift + Z', 'Desfazer / refazer'],
  ['Ctrl + C / X / V', 'Copiar, recortar e colar, também entre fluxogramas'],
  ['Ctrl + D', 'Duplicar'],
  ['Ctrl + A', 'Selecionar tudo'],
  ['Ctrl + roda do mouse', 'Zoom'],
  ['Arrastar no vazio', 'Selecionar uma área para mover ou apagar tudo junto'],
  ['Shift + arrastar', 'Somar outra área à seleção'],
  ['Arrastar na lista de arquivos', 'Mover o arquivo ou a pasta para outra pasta'],
  ['Arrastar com o botão direito', 'Mover o quadro (ou use a roda do mouse)'],
]

export function Shortcuts({ combos, onChange, onClose }: { combos: Combos; onChange: (c: Combos) => void; onClose: () => void }) {
  const [listening, setListening] = useState<Action | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!listening) return
    const h = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') { setListening(null); return }
      const combo = comboOf(e)
      if (!combo) return
      const taken = ACTIONS.find((a) => a.id !== listening && combos[a.id] === combo)
      if (!combo.includes('Alt+')) setError('O atalho precisa ter Alt, por exemplo Alt + Q ou Ctrl + Alt + Q.')
      else if (taken) setError(`${showCombo(combo)} já é usado em “${taken.name}”.`)
      else {
        onChange({ ...combos, [listening]: combo })
        setError(null)
        setListening(null)
      }
    }
    window.addEventListener('keydown', h, true)
    return () => window.removeEventListener('keydown', h, true)
  }, [listening, combos, onChange])

  return (
    <Modal onClose={onClose} className="wide">
      <h2>Atalhos</h2>
      <p>Clique em um atalho e aperte a nova combinação para trocar.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="shortcut-groups">
        {(['Criar no quadro', 'Editar o quadro', 'Arquivos e tela'] as const).map((group) => (
          <section key={group}>
            <h3>{group}</h3>
            {ACTIONS.filter((a) => a.group === group).map((a) => (
              <div className="shortcut" key={a.id}>
                <span>{a.name}</span>
                <button aria-label={`Trocar atalho de ${a.name}`} className={listening === a.id ? 'listening' : ''} onClick={() => { setError(null); setListening(a.id) }}>
                  {listening === a.id ? 'Aperte as teclas…' : showCombo(combos[a.id])}
                </button>
              </div>
            ))}
          </section>
        ))}
        <section>
          <h3>Fixos</h3>
          {FIXED.map(([keys, what]) => <div className="shortcut" key={keys}><span>{what}</span><kbd>{keys}</kbd></div>)}
        </section>
      </div>
      <footer>
        <button onClick={() => { setError(null); onChange(defaultCombos()) }}>Restaurar padrão</button>
        <button className="primary" onClick={onClose}>Fechar</button>
      </footer>
    </Modal>
  )
}

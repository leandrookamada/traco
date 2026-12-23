import { useState } from 'react'
import { Markdown, toggleCheckbox } from './Markdown.tsx'

const MODES = [['escrever', 'Escrever'], ['dividido', 'Lado a lado'], ['ler', 'Ler']] as const

export function NoteEditor({ initial, onChange, notice }: { initial: string; onChange: (t: string) => void; notice?: string }) {
  const [text, setText] = useState(initial)
  const [mode, setMode] = useState<(typeof MODES)[number][0]>(window.innerWidth < 900 ? 'escrever' : 'dividido')
  const change = (t: string) => { setText(t); onChange(t) }
  return (
    <div className="note-editor">
      {notice && <p className="notice">{notice}</p>}
      <div className="note-modes" role="group" aria-label="Modo de visualização">
        {MODES.map(([id, name]) => <button key={id} aria-pressed={mode === id} onClick={() => setMode(id)}>{name}</button>)}
      </div>
      <div className={`note-panes ${mode}`}>
        {mode !== 'ler' && (
          <textarea autoFocus spellCheck={false} value={text} onChange={(e) => change(e.target.value)}
            aria-label="Texto em Markdown" placeholder={'# Título\n\nEscreva em Markdown…\n- [ ] tarefa'} />
        )}
        {mode !== 'escrever' && <div className="note-preview"><Markdown text={text} onToggle={(l) => change(toggleCheckbox(text, l))} /></div>}
      </div>
    </div>
  )
}

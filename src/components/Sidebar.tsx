import { useState } from 'react'
import { canMove } from '../storage.ts'
import type { DirItem, Item } from '../storage.ts'
import { Icon } from './Icon.tsx'

export type SidebarAction = 'novoFluxo' | 'novaNota' | 'novaPasta' | 'renomear' | 'excluir'

interface Props {
  root: DirItem
  folder: string
  open: string | null
  collapsed: Set<string>
  titles: Record<'novoFluxo' | 'novaNota' | 'novaPasta', string>
  onFolder: (path: string) => void
  onFile: (item: Item) => void
  onAction: (a: SidebarAction, item?: Item) => void
  onMove: (item: Item, dest: DirItem) => void
  onSwitchFolder: () => void
}

export function Sidebar(p: Props) {
  const [dragged, setDragged] = useState<Item | null>(null)
  /** Caminho da pasta que vai receber o que está sendo arrastado. */
  const [over, setOver] = useState<string | null>(null)
  const stop = () => { setDragged(null); setOver(null) }
  const receive = (dest: DirItem) => ({
    onDragOver: (e: React.DragEvent) => {
      e.stopPropagation()
      const ok = dragged !== null && canMove(dragged, dest)
      if (ok) e.preventDefault() // é o que autoriza soltar aqui
      setOver(ok ? dest.path : null)
    },
    onDrop: (e: React.DragEvent) => {
      if (!dragged) return
      e.preventDefault()
      stop()
      p.onMove(dragged, dest)
    },
  })

  /** `home` é a pasta onde o item está: soltar sobre um arquivo leva para ela. */
  const row = (item: Item, depth: number, home: DirItem) => {
    const isDir = item.kind === 'dir'
    const shut = p.collapsed.has(item.path)
    const active = isDir ? p.folder === item.path : p.open === item.path
    return (
      <li key={item.path}>
        <div className={`row${active ? (isDir ? ' folder-active' : ' active') : ''}${over === item.path ? ' drop' : ''}${dragged?.path === item.path ? ' dragged' : ''}`}
          style={{ paddingLeft: 8 + depth * 14 }} draggable {...receive(isDir ? item : home)} onDragEnd={stop}
          onDragStart={(e) => {
            // tipo próprio: assim o nome não vira texto se o item for solto numa nota
            e.dataTransfer.setData('application/x-traco', item.path)
            e.dataTransfer.effectAllowed = 'move'
            setDragged(item)
          }}>
          <button className="name" title={item.name} aria-expanded={isDir ? !shut : undefined} aria-current={!isDir && active ? 'page' : undefined}
            onClick={() => (isDir ? p.onFolder(item.path) : p.onFile(item))}>
            <span className="caret">{isDir && <Icon name="abrir" />}</span>
            <Icon name={isDir ? 'dir' : item.type} />
            <span>{isDir ? item.name : item.name.replace(/\.md$/i, '')}</span>
          </button>
          <button className="act" title="Renomear" aria-label={`Renomear ${item.name}`} onClick={() => p.onAction('renomear', item)}><Icon name="editar" /></button>
          <button className="act" title="Excluir" aria-label={`Excluir ${item.name}`} onClick={() => p.onAction('excluir', item)}><Icon name="apagar" /></button>
        </div>
        {isDir && !shut && item.children.length > 0 && <ul>{item.children.map((c) => row(c, depth + 1, item))}</ul>}
      </li>
    )
  }
  return (
    <nav className="sidebar" aria-label="Arquivos" onDragOver={() => setOver(null)}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null) }}>
      <div className="create">
        <button title={p.titles.novaPasta} onClick={() => p.onAction('novaPasta')}><Icon name="dir" />Pasta</button>
        <button title={p.titles.novoFluxo} onClick={() => p.onAction('novoFluxo')}><Icon name="flow" />Fluxo</button>
        <button title={p.titles.novaNota} onClick={() => p.onAction('novaNota')}><Icon name="note" />Nota</button>
      </div>
      <button {...receive(p.root)} className={`root${p.folder === '' ? ' folder-active' : ''}${over === '' ? ' drop' : ''}`} title="Criar aqui, fora das subpastas" onClick={() => p.onFolder('')}>{p.root.name}</button>
      <ul className="tree">{p.root.children.map((c) => row(c, 0, p.root))}</ul>
      {!p.root.children.length && <p className="faint pad">Crie uma pasta para o projeto, por exemplo “Google Ads”, e depois os fluxogramas dentro dela.</p>}
      <button className="switch" onClick={p.onSwitchFolder}><Icon name="dir" />Trocar pasta do computador</button>
    </nav>
  )
}

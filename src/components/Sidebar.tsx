import type { DirItem, Item } from '../storage.ts'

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
  onSwitchFolder: () => void
}

function Icon({ kind }: { kind: 'dir' | 'flow' | 'note' }) {
  return (
    <svg className={`icon ${kind}`} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      {kind === 'dir' && <path d="M1.5 3.5h4.5l1.5 2h7v7.5h-13z" />}
      {kind === 'flow' && <path d="M5 1.5h6v3.5H5zM8 5v2.5M8 7.5l3.5 3.5L8 14.5 4.5 11z" />}
      {kind === 'note' && <path d="M3 1.5h10v13H3zM5.5 5h5M5.5 8h5M5.5 11h3" />}
    </svg>
  )
}

export function Sidebar(p: Props) {
  const row = (item: Item, depth: number) => {
    const isDir = item.kind === 'dir'
    const shut = p.collapsed.has(item.path)
    const active = isDir ? p.folder === item.path : p.open === item.path
    return (
      <li key={item.path}>
        <div className={`row${active ? (isDir ? ' folder-active' : ' active') : ''}`} style={{ paddingLeft: 8 + depth * 14 }}>
          <button className="name" title={item.name} aria-expanded={isDir ? !shut : undefined} aria-current={!isDir && active ? 'page' : undefined}
            onClick={() => (isDir ? p.onFolder(item.path) : p.onFile(item))}>
            <span className="caret">{isDir ? (shut ? '▸' : '▾') : ''}</span>
            <Icon kind={isDir ? 'dir' : item.type} />
            <span>{isDir ? item.name : item.name.replace(/\.md$/i, '')}</span>
          </button>
          <button className="act" title="Renomear" aria-label={`Renomear ${item.name}`} onClick={() => p.onAction('renomear', item)}>✎</button>
          <button className="act" title="Excluir" aria-label={`Excluir ${item.name}`} onClick={() => p.onAction('excluir', item)}>✕</button>
        </div>
        {isDir && !shut && item.children.length > 0 && <ul>{item.children.map((c) => row(c, depth + 1))}</ul>}
      </li>
    )
  }
  return (
    <nav className="sidebar" aria-label="Arquivos">
      <div className="create">
        <button title={p.titles.novaPasta} onClick={() => p.onAction('novaPasta')}><Icon kind="dir" />Pasta</button>
        <button title={p.titles.novoFluxo} onClick={() => p.onAction('novoFluxo')}><Icon kind="flow" />Fluxo</button>
        <button title={p.titles.novaNota} onClick={() => p.onAction('novaNota')}><Icon kind="note" />Nota</button>
      </div>
      <button className={`root${p.folder === '' ? ' folder-active' : ''}`} title="Criar aqui, fora das subpastas" onClick={() => p.onFolder('')}>{p.root.name}</button>
      <ul className="tree">{p.root.children.map((c) => row(c, 0))}</ul>
      {!p.root.children.length && <p className="faint pad">Crie uma pasta para o projeto, por exemplo “Google Ads”, e depois os fluxogramas dentro dela.</p>}
      <button className="switch" onClick={p.onSwitchFolder}>Trocar pasta do computador</button>
    </nav>
  )
}

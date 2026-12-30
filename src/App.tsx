import { useCallback, useEffect, useRef, useState } from 'react'
import { Ask, Shortcuts } from './components/Dialogs.tsx'
import type { Question } from './components/Dialogs.tsx'
import { FlowEditor } from './components/FlowEditor.tsx'
import { Icon } from './components/Icon.tsx'
import type { IconName } from './components/Icon.tsx'
import { Mark, Wordmark } from './components/Logo.tsx'
import { NoteEditor } from './components/NoteEditor.tsx'
import { Sidebar } from './components/Sidebar.tsx'
import type { SidebarAction } from './components/Sidebar.tsx'
import { looksLikeFlow, newFlowText, parseFlow } from './md.ts'
import type { FlowDoc } from './model.ts'
import { ACTIONS, comboOf, loadCombos, saveCombos, showCombo } from './shortcuts.ts'
import type { Combos } from './shortcuts.ts'
import {
  browserFolder, canMove, canPickFolder, countFiles, createFile, exists, findItem, hasAccess, lastFolder, moveItem, nameError, pickFolder, readTree, rememberFolder,
  renameItem, Saver,
} from './storage.ts'
import type { DirItem, FileItem, Item, SaveStatus } from './storage.ts'

interface Open { path: string; name: string; text: string; flow: FlowDoc | null; unsupported: boolean; version: number }

const STATUS: Record<SaveStatus, string> = { salvo: 'Salvo', salvando: 'Salvando…', conflito: 'Alterado por fora', erro: 'Não foi possível salvar' }
const LAST = 'traco.aberto'
let version = 0

export function App() {
  const [root, setRoot] = useState<DirItem | null>(null)
  const [previous, setPrevious] = useState<FileSystemDirectoryHandle | null>(null)
  /** Já se sabe se há uma pasta lembrada? Antes disso a tela inicial não aparece, para não piscar. */
  const [ready, setReady] = useState(false)
  const [folder, setFolder] = useState('')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState<Open | null>(null)
  const [status, setStatus] = useState<SaveStatus>('salvo')
  const [theme, setTheme] = useState(document.documentElement.dataset.theme ?? 'claro')
  const [combos, setCombos] = useState(loadCombos)
  const [question, setQuestion] = useState<{ q: Question; done: (v: string | null) => void } | null>(null)
  const [help, setHelp] = useState(false)
  const [code, setCode] = useState(false)
  const [sidebar, setSidebar] = useState(window.innerWidth > 760)
  const [toast, setToast] = useState<string | null>(null)
  const saver = useRef<Saver | null>(null)
  const busy = useRef(false)
  /** Releitura da pasta em andamento, ao voltar para a janela. */
  const syncing = useRef<Promise<void> | null>(null)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('traco.tema', theme)
  }, [theme])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 5000)
    return () => clearTimeout(t)
  }, [toast])

  const ask = (q: Question) => new Promise<string | null>((resolve) =>
    setQuestion({ q, done: (v) => { setQuestion(null); resolve(v) } }))

  function report(e: unknown) {
    if ((e as DOMException).name === 'AbortError') return
    console.error(e)
    setToast(`Não deu certo: ${(e as Error).message}`)
  }

  /** Uma operação de arquivo por vez, com erro mostrado ao usuário. Espera a releitura da pasta, para o clique não se perder. */
  async function guard(job: () => Promise<void>) {
    if (busy.current) return
    busy.current = true
    try {
      await syncing.current
      await job()
    } catch (e) {
      report(e)
    } finally {
      busy.current = false
    }
  }

  /* ---------- pasta e arquivos ---------- */

  function show(item: FileItem, text: string) {
    const flow = parseFlow(text)
    const mine = new Saver(item.handle, text, (s) => { if (saver.current === mine) setStatus(s) })
    saver.current = mine
    setStatus('salvo')
    setOpen({ path: item.path, name: item.name, text, flow, unsupported: !flow && looksLikeFlow(text), version: ++version })
    localStorage.setItem(LAST, item.path)
  }

  async function openFile(item: FileItem) {
    show(item, await (await item.handle.getFile()).text())
    setFolder(item.path.slice(0, item.path.lastIndexOf('/')))
    if (window.innerWidth <= 760) setSidebar(false)
  }

  /** Grava o que falta antes de sair do arquivo. Devolve false se o usuário quis ficar. */
  async function leave(): Promise<boolean> {
    ;(document.activeElement as HTMLElement | null)?.blur()
    const s = saver.current
    if (!s) return true
    await s.flush()
    if (s.dirty && (await ask({
      title: 'Sair sem salvar?', danger: true, confirm: 'Descartar alterações',
      message: 'As últimas alterações deste arquivo não puderam ser gravadas.',
    })) === null) return false
    s.discard()
    return true
  }

  function close() {
    saver.current?.discard()
    saver.current = null
    setOpen(null)
  }

  async function mount(handle: FileSystemDirectoryHandle) {
    const tree = await readTree(handle)
    close()
    setRoot(tree)
    setFolder('')
    setCollapsed(new Set())
    const last = findItem(tree, localStorage.getItem(LAST) ?? '')
    if (last?.kind === 'file') await openFile(last)
  }

  const choose = () => guard(async () => {
    const handle = canPickFolder() ? await pickFolder() : await browserFolder()
    if (!(await hasAccess(handle, true))) return setToast('Sem permissão para gravar nessa pasta.')
    if (!(await leave())) return
    await rememberFolder(handle)
    await mount(handle)
  })

  useEffect(() => {
    void guard(async () => {
      try {
        const handle = await lastFolder()
        if (!handle) return
        if (await hasAccess(handle, false)) await mount(handle).catch(() => setPrevious(null))
        else setPrevious(handle)
      } finally {
        setReady(true)
      }
    })
  }, [])

  const resume = () => guard(async () => {
    if (await hasAccess(previous!, true)) await mount(previous!)
  })

  const freeName = (dir: FileSystemDirectoryHandle, suffix: string, same = '') => async (v: string) => {
    const problem = nameError(v)
    if (problem) return problem
    if (v.toLowerCase() === same.toLowerCase()) return null
    return (await exists(dir, v + suffix)) ? 'Já existe um item com este nome aqui.' : null
  }

  const holdsOpen = (item: Item) => open !== null && (open.path === item.path || open.path.startsWith(`${item.path}/`))

  /** Algo mudou de lugar no disco: relê a árvore e leva junto a pasta selecionada, as recolhidas e o arquivo aberto. */
  async function follow(from: string, to: string) {
    const now = (path: string) => (path === from || path.startsWith(`${from}/`) ? to + path.slice(from.length) : path)
    const tree = await readTree(root!.handle)
    setRoot(tree)
    setFolder(now)
    setCollapsed((c) => new Set([...c].map(now)))
    if (!open || now(open.path) === open.path) return
    const item = findItem(tree, now(open.path))
    if (item?.kind === 'file') await openFile(item)
  }

  async function move(item: Item, dest: DirItem) {
    if (!canMove(item, dest)) return
    if (await exists(dest.handle, item.name)) return setToast(`Já existe “${item.name}” em “${dest.name}”. Nada foi movido.`)
    if (holdsOpen(item) && !(await leave())) return
    await moveItem(item, dest)
    await follow(item.path, `${dest.path}/${item.name}`)
  }

  async function fileAction(action: SidebarAction, item?: Item) {
    if (!root) return
    if (action === 'renomear' || action === 'excluir') {
      const target = item!
      const suffix = target.kind === 'file' ? target.name.slice(-3) : ''
      const label = target.kind === 'file' ? target.name.slice(0, -3) : target.name
      const inside = holdsOpen(target)
      const base = target.path.slice(0, target.path.lastIndexOf('/'))

      if (action === 'renomear') {
        const name = await ask({ title: `Renomear “${label}”`, initial: label, confirm: 'Renomear', validate: freeName(target.parent!, suffix, label) })
        if (name === null || name === label || (inside && !(await leave()))) return
        await renameItem(target, name + suffix)
        await follow(target.path, `${base}/${name}${suffix}`)
        return
      }
      const n = target.kind === 'dir' ? await countFiles(target.handle) : 0
      const ok = await ask({
        title: `Excluir “${label}”?`, danger: true, confirm: 'Excluir',
        message: target.kind === 'file' ? 'O arquivo é apagado do computador e não vai para a lixeira.'
          : `A pasta e tudo dentro dela (${n} ${n === 1 ? 'arquivo' : 'arquivos'}) são apagados do computador e não vão para a lixeira.`,
      })
      if (ok === null) return
      if (inside) {
        saver.current?.discard()
        await saver.current?.flush()
        close()
      }
      await target.parent!.removeEntry(target.name, { recursive: true })
      if (folder === target.path || folder.startsWith(`${target.path}/`)) setFolder(base)
      setRoot(await readTree(root.handle))
      return
    }

    const found = findItem(root, folder)
    const dir = found?.kind === 'dir' ? found : root
    const where = [root.name, ...dir.path.split('/').filter(Boolean)].join(' / ')
    const suffix = action === 'novaPasta' ? '' : '.md'
    const title = { novaPasta: 'Nova pasta', novoFluxo: 'Novo fluxograma', novaNota: 'Novo arquivo de notas' }[action]
    const name = await ask({ title, message: `Em ${where}`, initial: '', confirm: 'Criar', validate: freeName(dir.handle, suffix) })
    if (name === null) return
    if (action === 'novaPasta') await dir.handle.getDirectoryHandle(name, { create: true })
    else {
      if (!(await leave())) return
      await createFile(dir.handle, name + suffix, action === 'novoFluxo' ? newFlowText(name) : `# ${name}\n\n`)
    }
    const tree = await readTree(root.handle)
    setRoot(tree)
    setCollapsed((c) => new Set([...c].filter((p) => p !== dir.path)))
    const made = findItem(tree, `${dir.path}/${name}${suffix}`)
    if (made?.kind === 'dir') setFolder(made.path)
    else if (made) await openFile(made)
  }

  /* ---------- sincronização com o disco ---------- */

  const change = useCallback((text: string) => saver.current?.schedule(text), [])

  const reload = () => guard(async () => {
    const item = open && root && findItem(root, open.path)
    if (item?.kind !== 'file') return
    saver.current?.discard()
    show(item, await (await item.handle.getFile()).text())
  })

  async function onFocus() {
    if (!root || busy.current || syncing.current) return
    const sync = async () => {
      const tree = await readTree(root.handle)
      setRoot(tree)
      const current = saver.current
      const text = await current?.changedOutside()
      const item = open && findItem(tree, open.path)
      if (typeof text === 'string' && item?.kind === 'file' && saver.current === current && !document.activeElement?.closest('.stage')) {
        show(item, text)
        setToast('O arquivo foi alterado fora daqui e foi recarregado.')
      }
    }
    syncing.current = sync().catch(report).finally(() => { syncing.current = null })
    await syncing.current
  }

  /* ---------- atalhos gerais ---------- */

  function onKey(e: KeyboardEvent) {
    if (document.querySelector('dialog[open]')) return
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault()
      void saver.current?.flush()
      return
    }
    const combo = comboOf(e)
    const action = combo && ACTIONS.find((a) => combos[a.id] === combo)
    if (!action) return
    if (action.group !== 'Arquivos e tela') {
      if (open?.flow) return
      e.preventDefault()
      if (root) setToast('Abra ou crie um fluxograma para usar este atalho.')
      return
    }
    e.preventDefault()
    if (e.repeat) return
    if (action.id === 'tema') setTheme((t) => (t === 'escuro' ? 'claro' : 'escuro'))
    else if (action.id === 'codigo') setCode((c) => !c)
    else void guard(() => fileAction(action.id as SidebarAction))
  }

  const live = useRef({ onKey, onFocus })
  live.current = { onKey, onFocus }
  useEffect(() => {
    const key = (e: KeyboardEvent) => live.current.onKey(e)
    const focus = () => void live.current.onFocus()
    const unload = (e: BeforeUnloadEvent) => {
      if (!saver.current?.dirty) return
      void saver.current.flush()
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    window.addEventListener('focus', focus)
    window.addEventListener('beforeunload', unload)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('focus', focus)
      window.removeEventListener('beforeunload', unload)
    }
  }, [])

  const changeCombos = useCallback((c: Combos) => { setCombos(c); saveCombos(c) }, [])
  const tip = (id: 'novoFluxo' | 'novaNota' | 'novaPasta') => `${ACTIONS.find((a) => a.id === id)!.name} (${showCombo(combos[id])})`
  const themeButton = (
    <button className="square" aria-label={theme === 'escuro' ? 'Usar fundo branco' : 'Usar fundo preto'} title={`Fundo branco / preto (${showCombo(combos.tema)})`}
      onClick={() => setTheme(theme === 'escuro' ? 'claro' : 'escuro')}>
      <Icon key={theme} name={theme === 'escuro' ? 'sol' : 'lua'} className="redraw" />
    </button>
  )

  return (
    <div className="app">
      {root ? (
        <>
          <header className="top">
            <Mark />
            <button className="square" aria-label={sidebar ? 'Esconder arquivos' : 'Mostrar arquivos'} aria-expanded={sidebar} onClick={() => setSidebar(!sidebar)}><Icon name="arquivos" /></button>
            <div className="crumbs">
              {open ? <><span className="faint">{open.path.split('/').slice(1, -1).map((p) => `${p} / `).join('')}</span><strong>{open.name}</strong></> : <strong>Traço</strong>}
            </div>
            {open && <span className={`status ${status}`} role="status">{status === 'salvo' ? <Icon name="certo" className="redraw" /> : <i className="dot" />}{STATUS[status]}</span>}
            <span className="grow" />
            {open?.flow && <button aria-pressed={code} title={`Ver o Markdown (${showCombo(combos.codigo)})`} onClick={() => setCode(!code)}><Icon name="codigo" /><span className="text">Markdown</span></button>}
            <button onClick={() => setHelp(true)}><Icon name="teclado" /><span className="text">Atalhos</span></button>
            {themeButton}
          </header>
          {(status === 'conflito' || status === 'erro') && open && (
            <div className="banner" role="alert">
              {status === 'conflito' ? 'Este arquivo foi alterado por outro programa enquanto você editava aqui.' : 'O navegador não conseguiu gravar o arquivo. Ele pode ter sido movido, apagado ou estar sem permissão.'}
              {status === 'conflito' && <button onClick={reload}>Usar a versão do disco</button>}
              <button onClick={() => void saver.current?.flush(status === 'conflito')}>{status === 'conflito' ? 'Manter a minha' : 'Tentar de novo'}</button>
            </div>
          )}
          <div className="body">
            {sidebar && (
              <Sidebar root={root} folder={folder} open={open?.path ?? null} collapsed={collapsed}
                titles={{ novoFluxo: tip('novoFluxo'), novaNota: tip('novaNota'), novaPasta: tip('novaPasta') }}
                onFolder={(path) => {
                  // clicar numa pasta seleciona; clicar de novo abre/fecha
                  if (path && (folder === path || collapsed.has(path))) setCollapsed((c) => { const n = new Set(c); if (!n.delete(path)) n.add(path); return n })
                  setFolder(path)
                }}
                onFile={(item) => { if (item.path !== open?.path) void guard(async () => { if (item.kind === 'file' && (await leave())) await openFile(item) }) }}
                onAction={(a, item) => void guard(() => fileAction(a, item))}
                onMove={(item, dest) => void guard(() => move(item, dest))}
                onSwitchFolder={() => void choose()} />
            )}
            <main>
              {!open && (
                <div className="blank">
                  <h1>{root.children.length ? 'Escolha um arquivo ao lado' : 'Comece pela pasta do projeto'}</h1>
                  <p>Pastas e arquivos criados aqui aparecem de verdade em “{root.name}”.</p>
                  <div className="choices">
                    {(['novaPasta', 'novoFluxo', 'novaNota'] as const).map((id) => (
                      <button key={id} onClick={() => void guard(() => fileAction(id))}><Icon name={{ novaPasta: 'dir', novoFluxo: 'flow', novaNota: 'note' }[id] as IconName} />{ACTIONS.find((a) => a.id === id)!.name}<kbd>{showCombo(combos[id])}</kbd></button>
                    ))}
                  </div>
                </div>
              )}
              {open?.flow && <FlowEditor key={open.version} name={open.name.replace(/\.md$/i, '')} initial={open.flow} combos={combos} showCode={code} onCloseCode={() => setCode(false)} onChange={change} onToast={setToast} />}
              {open && !open.flow && <NoteEditor key={open.version} initial={open.text} onChange={change}
                notice={open.unsupported ? 'Este fluxograma usa recursos do Mermaid que o quadro não desenha (como uma seta ligada a um grupo inteiro). Ele abriu como texto para nada ser perdido.' : undefined} />}
            </main>
          </div>
        </>
      ) : ready && (
        <div className="welcome">
          <div className="welcome-theme">{themeButton}</div>
          <div className="intro">
          <h1 aria-label="Traço"><Wordmark /></h1>
          <p className="lead">Fluxogramas e notas feitos no teclado, gravados como arquivos <code>.md</code> numa pasta sua.</p>
          {canPickFolder() ? <>
            {previous && <button className="primary big" onClick={() => void resume()}>Continuar em “{previous.name}”</button>}
            <button className={previous ? 'big' : 'primary big'} onClick={() => void choose()}>Escolher uma pasta do computador</button>
            <p className="faint">O navegador vai pedir permissão para ler e gravar nessa pasta. Nada é enviado para a internet.</p>
          </> : <>
            <button className="primary big" onClick={() => void choose()}>Usar o armazenamento do navegador</button>
            <p className="faint">Este navegador não grava em pastas do computador. Para ter os arquivos .md numa pasta de verdade, abra no Chrome ou no Edge. Aqui, eles somem se você limpar os dados do navegador.</p>
          </>}
          </div>
        </div>
      )}
      {question && <Ask q={question.q} onDone={question.done} />}
      {help && <Shortcuts combos={combos} onChange={changeCombos} onClose={() => setHelp(false)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  )
}

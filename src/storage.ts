import { looksLikeFlow } from './md.ts'

/* Acesso à pasta do usuário pela File System Access API. Nada sai do computador. */

declare global {
  interface Window {
    showDirectoryPicker?: (o?: { id?: string; mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>
  }
  interface FileSystemHandle {
    queryPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>
    requestPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>
  }
}

export interface FileItem { kind: 'file'; name: string; path: string; type: 'flow' | 'note'; handle: FileSystemFileHandle; parent: FileSystemDirectoryHandle }
export interface DirItem { kind: 'dir'; name: string; path: string; handle: FileSystemDirectoryHandle; parent: FileSystemDirectoryHandle | null; children: Item[] }
export type Item = FileItem | DirItem

export const canPickFolder = () => typeof window.showDirectoryPicker === 'function'
export const pickFolder = () => window.showDirectoryPicker!({ id: 'traco', mode: 'readwrite' })
export const browserFolder = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Traço', { create: true })

export async function hasAccess(dir: FileSystemDirectoryHandle, ask: boolean): Promise<boolean> {
  if (!dir.queryPermission) return true
  if ((await dir.queryPermission({ mode: 'readwrite' })) === 'granted') return true
  return ask && (await dir.requestPermission!({ mode: 'readwrite' })) === 'granted'
}

/* O navegador só deixa guardar a referência da pasta no IndexedDB; o conteúdo dos arquivos nunca vai para lá. */
function idb<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('traco', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('pasta')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const request = run(open.result.transaction('pasta', mode).objectStore('pasta'))
      request.onsuccess = () => { resolve(request.result); open.result.close() }
      request.onerror = () => { reject(request.error); open.result.close() }
    }
  })
}
export const rememberFolder = (dir: FileSystemDirectoryHandle) => idb('readwrite', (s) => s.put(dir, 'raiz')).catch(() => {})
export const lastFolder = () => idb<FileSystemDirectoryHandle | undefined>('readonly', (s) => s.get('raiz')).catch(() => undefined)

const byName = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' })

/** Lista pastas e arquivos .md; ignora ocultos e node_modules. */
export async function readTree(handle: FileSystemDirectoryHandle, path = '', parent: FileSystemDirectoryHandle | null = null): Promise<DirItem> {
  const jobs: Promise<Item | null>[] = []
  for await (const [name, child] of handle.entries()) {
    if (name.startsWith('.') || name === 'node_modules') continue
    const childPath = `${path}/${name}`
    if (child.kind === 'directory') jobs.push(readTree(child as FileSystemDirectoryHandle, childPath, handle))
    else if (/\.md$/i.test(name)) {
      const file = child as FileSystemFileHandle
      jobs.push(file.getFile()
        .then((f) => f.slice(0, 16384).text())
        .then((head): Item => ({ kind: 'file', name, path: childPath, type: looksLikeFlow(head) ? 'flow' : 'note', handle: file, parent: handle }))
        .catch(() => null))
    }
  }
  const children = (await Promise.all(jobs)).filter((i) => i !== null)
  children.sort((a, b) => (a.kind === b.kind ? byName.compare(a.name, b.name) : a.kind === 'dir' ? -1 : 1))
  return { kind: 'dir', name: handle.name, path, handle, parent, children }
}

export function findItem(root: DirItem, path: string): Item | null {
  if (root.path === path) return root
  for (const c of root.children) {
    if (c.path === path) return c
    if (c.kind === 'dir' && path.startsWith(`${c.path}/`)) return findItem(c, path)
  }
  return null
}

export function nameError(name: string): string | null {
  if (!name) return 'Digite um nome.'
  if (/[\\/:*?"<>|]/.test(name) || /[\u0000-\u001f]/.test(name)) return 'Não use estes caracteres: \\ / : * ? " < > |'
  if (/^\.|\.$/.test(name)) return 'O nome não pode começar nem terminar com ponto.'
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)) return 'Este nome é reservado pelo Windows.'
  return null
}

export async function exists(dir: FileSystemDirectoryHandle, name: string): Promise<boolean> {
  const missing = (e: unknown) => {
    const n = (e as DOMException).name
    if (n === 'NotFoundError') return false
    if (n === 'TypeMismatchError') return true
    throw e
  }
  return (await dir.getFileHandle(name).then(() => true, missing)) || (await dir.getDirectoryHandle(name).then(() => true, missing))
}

export async function writeText(file: FileSystemFileHandle, content: string | Blob): Promise<void> {
  const w = await file.createWritable()
  try {
    await w.write(content)
  } catch (e) {
    await w.abort().catch(() => {})
    throw e
  }
  await w.close()
}

export async function createFile(dir: FileSystemDirectoryHandle, name: string, text: string): Promise<void> {
  await writeText(await dir.getFileHandle(name, { create: true }), text)
}

async function copyDir(from: FileSystemDirectoryHandle, to: FileSystemDirectoryHandle): Promise<void> {
  for await (const [name, child] of from.entries()) {
    if (child.kind === 'directory') await copyDir(child as FileSystemDirectoryHandle, await to.getDirectoryHandle(name, { create: true }))
    else await writeText(await to.getFileHandle(name, { create: true }), await (child as FileSystemFileHandle).getFile())
  }
}

/** A API não tem "renomear" nem "mover" para pastas: copia tudo e só então apaga o original.
 * O nome `to` precisa estar livre em `dest`: se a cópia falha, o que houver lá é apagado. */
async function moveTo(kind: Item['kind'], parent: FileSystemDirectoryHandle, from: string, dest: FileSystemDirectoryHandle, to: string): Promise<void> {
  try {
    if (kind === 'dir') await copyDir(await parent.getDirectoryHandle(from), await dest.getDirectoryHandle(to, { create: true }))
    else await writeText(await dest.getFileHandle(to, { create: true }), await (await parent.getFileHandle(from)).getFile())
  } catch (e) {
    await dest.removeEntry(to, { recursive: true }).catch(() => {})
    throw e
  }
  await parent.removeEntry(from, { recursive: true })
}

/** Mover para onde já está não muda nada, e copiar uma pasta para dentro dela mesma não teria fim. */
export const canMove = (item: Item, dest: DirItem): boolean =>
  dest.path !== item.path.slice(0, item.path.lastIndexOf('/')) && dest.path !== item.path && !dest.path.startsWith(`${item.path}/`)

export const moveItem = (item: Item, dest: DirItem) => moveTo(item.kind, item.parent!, item.name, dest.handle, item.name)

export async function renameItem(item: Item, to: string): Promise<void> {
  const parent = item.parent!
  if (item.name.toLowerCase() === to.toLowerCase()) {
    // no Windows e no macOS "Teste" e "teste" são o mesmo arquivo: passa por um nome temporário
    const temp = `${to}.renomeando-${Date.now()}`
    await moveTo(item.kind, parent, item.name, parent, temp)
    await moveTo(item.kind, parent, temp, parent, to)
  } else await moveTo(item.kind, parent, item.name, parent, to)
}

export async function countFiles(dir: FileSystemDirectoryHandle): Promise<number> {
  let n = 0
  for await (const child of dir.values()) n += child.kind === 'directory' ? await countFiles(child as FileSystemDirectoryHandle) : 1
  return n
}

export type SaveStatus = 'salvo' | 'salvando' | 'conflito' | 'erro'

/** Salvamento automático de um arquivo, com detecção de alteração feita por outro programa. */
export class Saver {
  readonly file: FileSystemFileHandle
  private disk: string
  private pending: string | null = null
  private timer = 0
  private chain: Promise<void> = Promise.resolve()
  private onStatus: (s: SaveStatus) => void

  constructor(file: FileSystemFileHandle, disk: string, onStatus: (s: SaveStatus) => void) {
    this.file = file
    this.disk = disk
    this.onStatus = onStatus
  }

  get dirty() { return this.pending !== null }

  schedule(text: string) {
    this.pending = text
    this.onStatus('salvando')
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => void this.flush(), 500)
  }

  flush(force = false): Promise<void> {
    clearTimeout(this.timer)
    this.chain = this.chain.then(async () => {
      const text = this.pending
      if (text === null) return
      try {
        if (!force && (await (await this.file.getFile()).text()) !== this.disk) return this.onStatus('conflito')
        await writeText(this.file, text)
        this.disk = text
        if (this.pending === text) {
          this.pending = null
          this.onStatus('salvo')
        }
      } catch (e) {
        console.error(e)
        this.onStatus('erro')
      }
    })
    return this.chain
  }

  discard() {
    clearTimeout(this.timer)
    this.pending = null
  }

  /** Texto novo se outro programa alterou o arquivo e não há nada nosso pendente. */
  async changedOutside(): Promise<string | null> {
    await this.chain
    if (this.dirty) return null
    const text = await (await this.file.getFile()).text().catch(() => this.disk)
    return text !== this.disk && !this.dirty ? text : null
  }
}

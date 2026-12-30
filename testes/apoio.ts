import { expect, test as base } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

/* A pasta do usuário é trocada por uma pasta interna do navegador, vazia a cada teste:
 * o app roda igual e nenhum arquivo do computador é tocado. */
const PASTA = 'Testes'

export const FLUXO = '# Fluxo\n\n```mermaid\nflowchart TD\n  n1["Começo"]\n  %% @pos n1 0 0\n```\n'

export const test = base.extend<{ errosEsperados: boolean }>({
  /** Para testes que provocam uma falha de propósito, que o app registra no console. */
  errosEsperados: [false, { option: true }],
  page: async ({ page, errosEsperados }, use) => {
    const problemas: string[] = []
    page.on('pageerror', (e) => problemas.push(e.message))
    page.on('console', (m) => { if (m.type() === 'error') problemas.push(m.text()) })
    await page.addInitScript((nome) => {
      window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(nome, { create: true })
    }, PASTA)
    await use(page)
    if (!errosEsperados) expect(problemas, 'erros no console').toEqual([])
  },
})
export { expect }

/** Abre o app numa pasta com estes arquivos. Caminho terminado em "/" cria uma pasta vazia. */
export async function abrir(page: Page, arquivos: Record<string, string> = {}) {
  await page.goto('/')
  await page.evaluate(async ([nome, lista]) => {
    const raiz = await (await navigator.storage.getDirectory()).getDirectoryHandle(nome, { create: true })
    for (const [caminho, texto] of Object.entries(lista)) {
      const partes = caminho.split('/')
      const arquivo = partes.pop()!
      let dir = raiz
      for (const p of partes) dir = await dir.getDirectoryHandle(p, { create: true })
      if (!arquivo) continue
      const w = await (await dir.getFileHandle(arquivo, { create: true })).createWritable()
      await w.write(texto)
      await w.close()
    }
  }, [PASTA, arquivos] as const)
  await page.getByRole('button', { name: 'Escolher uma pasta do computador' }).click()
  await expect(page.getByRole('navigation', { name: 'Arquivos' })).toBeVisible()
}

/** Tudo o que está gravado: caminho → texto. Pastas terminam em "/" e têm texto vazio. */
export const disco = (page: Page) => page.evaluate(async (nome) => {
  const tudo: Record<string, string> = {}
  const ler = async (dir: FileSystemDirectoryHandle, base: string) => {
    for await (const [n, h] of dir.entries()) {
      if (h.kind === 'directory') {
        tudo[`${base}${n}/`] = ''
        await ler(h as FileSystemDirectoryHandle, `${base}${n}/`)
      } else tudo[base + n] = await (await (h as FileSystemFileHandle).getFile()).text()
    }
  }
  const raiz = await (await navigator.storage.getDirectory()).getDirectoryHandle(nome)
  for (;;) {
    try {
      await ler(raiz, '')
      return tudo
    } catch (e) {
      // o app mudou algo de lugar durante a leitura: lê de novo
      if ((e as DOMException).name !== 'NotFoundError') throw e
      for (const k in tudo) delete tudo[k]
    }
  }
}, PASTA)

export const caminhos = async (page: Page) => Object.keys(await disco(page)).sort()

/** Linha do sidebar, pelo nome que aparece na tela. */
export const linha = (page: Page, nome: string): Locator =>
  page.locator('.tree .row').filter({ has: page.locator('.name > span:last-child').getByText(nome, { exact: true }) })

/** Leva o item até o destino com o mouse, em passos, sem soltar. */
export async function levar(page: Page, de: Locator, para: Locator) {
  const a = (await de.boundingBox())!
  const b = (await para.boundingBox())!
  await page.mouse.move(a.x + 60, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(a.x + 70, a.y + a.height / 2 + 6, { steps: 3 })
  await page.mouse.move(b.x + 70, b.y + b.height / 2, { steps: 8 })
}

export async function arrastar(page: Page, de: Locator, para: Locator) {
  await levar(page, de, para)
  await page.mouse.up()
}

/** Responde à janela que pede um nome. */
export async function responder(page: Page, nome: string) {
  await page.getByRole('textbox', { name: 'Nome' }).fill(nome)
  await page.keyboard.press('Enter')
  await expect(page.locator('dialog')).toHaveCount(0)
}

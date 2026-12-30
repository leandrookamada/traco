import { abrir, arrastar, caminhos, disco, expect, FLUXO, levar, linha, test } from './apoio.ts'

/* Os cuidados ao mover, listados em ERROS.md. */

test('nome repetido no destino: não sobrescreve e avisa', async ({ page }) => {
  const antes = { 'Destino/': '', 'Destino/a.md': 'do destino', 'a.md': 'da raiz' }
  await abrir(page, antes)
  await arrastar(page, linha(page, 'a').last(), linha(page, 'Destino'))
  await expect(page.locator('.toast')).toHaveText('Já existe “a.md” em “Destino”. Nada foi movido.')
  expect(await disco(page)).toEqual(antes)
})

test('não aceita pasta nela mesma, numa subpasta sua, nem onde já está', async ({ page }) => {
  await abrir(page, { 'Mãe/Filha/a.md': FLUXO, 'Mãe/b.md': 'x' })
  const antes = await disco(page)
  for (const [de, para] of [['Mãe', 'Mãe'], ['Mãe', 'Filha'], ['Mãe', 'a'], ['Filha', 'Mãe'], ['Filha', 'b']]) {
    await levar(page, linha(page, de), linha(page, para))
    await expect(page.locator('.drop')).toHaveCount(0)
    await page.mouse.up()
  }
  await arrastar(page, linha(page, 'Mãe'), page.locator('.sidebar .root'))
  // um movimento aceito no fim prova que os anteriores já teriam aparecido
  await arrastar(page, linha(page, 'b'), page.locator('.sidebar .root'))
  await expect.poll(() => disco(page)).toEqual({ 'Mãe/': '', 'Mãe/Filha/': '', 'Mãe/Filha/a.md': antes['Mãe/Filha/a.md'], 'b.md': 'x' })
})

test('soltar sobre um arquivo leva para a pasta dele, com destaque no caminho', async ({ page }) => {
  await abrir(page, { 'Destino/a.md': FLUXO, 'solto.md': 'x' })
  await levar(page, linha(page, 'solto'), linha(page, 'a'))
  await expect(linha(page, 'Destino')).toHaveClass(/drop/)
  await page.mouse.up()
  await expect.poll(() => caminhos(page)).toEqual(['Destino/', 'Destino/a.md', 'Destino/solto.md'])
  await expect(page.locator('.drop, .dragged')).toHaveCount(0)
})

test.describe('falha no meio da cópia', () => {
  test.use({ errosEsperados: true })
  test('mantém o original e apaga a cópia incompleta', async ({ page }) => {
    await abrir(page, { 'Destino/': '', 'Projeto/a.md': 'um', 'Projeto/b.md': 'dois' })
    const antes = await disco(page)
    await page.evaluate(() => {
      const original = FileSystemFileHandle.prototype.createWritable
      let n = 0
      FileSystemFileHandle.prototype.createWritable = function (...a) {
        return ++n === 2 ? Promise.reject(new Error('disco cheio')) : original.apply(this, a)
      }
    })
    await arrastar(page, linha(page, 'Projeto'), linha(page, 'Destino'))
    await expect(page.locator('.toast')).toHaveText('Não deu certo: disco cheio')
    expect(await disco(page)).toEqual(antes)
  })
})

test('mover o arquivo aberto grava o texto pendente e o mantém aberto', async ({ page }) => {
  await abrir(page, { 'Destino/': '', 'ideias.md': 'antes' })
  await linha(page, 'ideias').locator('.name').click()
  const texto = page.getByRole('textbox', { name: 'Texto em Markdown' })
  await texto.fill('digitado agora')
  await arrastar(page, linha(page, 'ideias'), linha(page, 'Destino'))
  await expect(page.locator('.crumbs')).toHaveText('Destino / ideias.md')
  await expect(texto).toHaveValue('digitado agora')
  expect(await disco(page)).toEqual({ 'Destino/': '', 'Destino/ideias.md': 'digitado agora' })

  await texto.fill('depois de mover') // e continua gravando no lugar novo
  await expect.poll(() => disco(page)).toEqual({ 'Destino/': '', 'Destino/ideias.md': 'depois de mover' })
})

test('mover a pasta do arquivo aberto o mantém aberto', async ({ page }) => {
  await abrir(page, { 'Destino/': '', 'Projeto/a.md': FLUXO })
  await linha(page, 'a').locator('.name').click()
  await arrastar(page, linha(page, 'Projeto'), linha(page, 'Destino'))
  await expect(page.locator('.crumbs')).toHaveText('Destino / Projeto / a.md')
  await expect(page.locator('.node')).toHaveCount(1)
})

test('pasta recolhida continua recolhida depois de movida', async ({ page }) => {
  await abrir(page, { 'Destino/': '', 'Projeto/a.md': FLUXO })
  await linha(page, 'Projeto').locator('.name').click()
  await linha(page, 'Projeto').locator('.name').click()
  await arrastar(page, linha(page, 'Projeto'), linha(page, 'Destino'))
  await expect.poll(() => caminhos(page)).toEqual(['Destino/', 'Destino/Projeto/', 'Destino/Projeto/a.md'])
  await expect(linha(page, 'Projeto').locator('.name')).toHaveAttribute('aria-expanded', 'false')
})

test('clicar com um pequeno tremor abre o arquivo, sem arrastar', async ({ page }) => {
  await abrir(page, { 'Destino/': '', 'a.md': FLUXO })
  const b = (await linha(page, 'a').boundingBox())!
  await page.mouse.move(b.x + 60, b.y + 12)
  await page.mouse.down()
  await page.mouse.move(b.x + 62, b.y + 13)
  await page.mouse.up()
  await expect(page.locator('.crumbs')).toHaveText('a.md')
})

test('soltar um item numa nota não escreve nada nela', async ({ page }) => {
  await abrir(page, { 'a.md': 'x', 'ideias.md': 'texto' })
  await linha(page, 'ideias').locator('.name').click()
  const texto = page.getByRole('textbox', { name: 'Texto em Markdown' })
  await arrastar(page, linha(page, 'a'), texto)
  await expect(page.locator('.dragged')).toHaveCount(0)
  await expect(texto).toHaveValue('texto')
})

import { abrir, arrastar, caminhos, expect, FLUXO, levar, linha, responder, test } from './apoio.ts'

/* Um teste (ou mais) para cada erro de ERROS.md, com o número no nome.
 * `test.fail` marca erro ainda aberto: o teste roda e a falha é esperada. Quando a correção chega,
 * ele passa, o fluxo acusa, e aí é trocar por `test` e marcar o erro como corrigido em ERROS.md. */

test('ERR-001 arrastar um arquivo para uma pasta', async ({ page }) => {
  await abrir(page, { 'Destino/': '', 'solto.md': FLUXO })
  await arrastar(page, linha(page, 'solto'), linha(page, 'Destino'))
  await expect.poll(() => caminhos(page)).toEqual(['Destino/', 'Destino/solto.md'])
})

test('ERR-001 arrastar uma pasta para outra', async ({ page }) => {
  await abrir(page, { 'Destino/': '', 'Projeto/dentro/a.md': FLUXO })
  await arrastar(page, linha(page, 'Projeto'), linha(page, 'Destino'))
  await expect.poll(() => caminhos(page))
    .toEqual(['Destino/', 'Destino/Projeto/', 'Destino/Projeto/dentro/', 'Destino/Projeto/dentro/a.md'])
})

test('ERR-001 arrastar um arquivo de volta para a raiz', async ({ page }) => {
  await abrir(page, { 'Projeto/a.md': FLUXO })
  await arrastar(page, linha(page, 'a'), page.locator('.sidebar .root'))
  await expect.poll(() => caminhos(page)).toEqual(['Projeto/', 'a.md'])
})

test('ERR-002 a tela inicial não pisca ao abrir a pasta lembrada', async ({ page }) => {
  await abrir(page, { 'a.md': FLUXO })
  await page.addInitScript(() => {
    new MutationObserver(() => { if (document.querySelector('.welcome')) document.documentElement.dataset.piscou = 'sim' })
      .observe(document, { childList: true, subtree: true })
  })
  await page.reload()
  await expect(linha(page, 'a')).toBeVisible()
  await expect(page.locator('html')).not.toHaveAttribute('data-piscou')
})

test('ERR-003 Esc desfaz o nó criado por engano e volta ao anterior', async ({ page }) => {
  await abrir(page, { 'fluxo.md': FLUXO })
  await linha(page, 'fluxo').locator('.name').click()
  await page.locator('.node').click()
  await page.keyboard.press('Alt+KeyC')
  await expect(page.locator('.node')).toHaveCount(2)
  await page.keyboard.press('Escape')
  await expect(page.locator('.node')).toHaveCount(1)
  await page.keyboard.press('Alt+KeyP') // o próximo sai ligado ao nó anterior
  await expect(page.locator('.node')).toHaveCount(2)
  await expect(page.locator('g.edge')).toHaveCount(1)
})

test('ERR-004 a logo não mostra pontinhos antes de ser escrita', async ({ page }) => {
  await page.goto('/')
  const logo = page.locator('.wordmark')
  await expect(logo).toBeVisible()
  // congela tudo no primeiro instante; sem os traços, a imagem tem que ser a mesma
  await logo.evaluate((svg) => {
    for (const a of document.getAnimations()) {
      a.pause()
      const el = (a.effect as KeyframeEffect).target!
      if (svg.contains(el)) a.currentTime = 0
      else a.finish()
    }
  })
  const inicio = await logo.screenshot({ animations: 'allow' })
  await logo.evaluate((svg) => svg.querySelectorAll('path').forEach((p) => { p.style.visibility = 'hidden' }))
  expect(inicio.equals(await logo.screenshot({ animations: 'allow' }))).toBe(true)
})

test('ERR-005 pasta recolhida continua recolhida ao ser renomeada', async ({ page }) => {
  await abrir(page, { 'Projeto/a.md': FLUXO })
  await linha(page, 'Projeto').locator('.name').click()
  await linha(page, 'Projeto').locator('.name').click()
  await page.getByRole('button', { name: 'Renomear Projeto' }).click()
  await responder(page, 'Novo')
  await expect(linha(page, 'Novo')).toBeVisible()
  await expect(linha(page, 'a')).toHaveCount(0)
})

test.fail('ERR-006 o texto da seta não tapa a linha nem a ponta com nós quase alinhados', async ({ page }) => {
  const desvio = 2 // com 0, a seta sai reta e o texto fica no meio dela
  await abrir(page, { 'fluxo.md': `# F\n\n\`\`\`mermaid\nflowchart LR\n  n1{"Tem em estoque?"}\n  n2["Separar"]\n  n1 -->|"Sim"| n2\n  %% @pos n1 0 0\n  %% @pos n2 270 ${desvio}\n\`\`\`\n` })
  await linha(page, 'fluxo').locator('.name').click()
  const texto = (await page.locator('.edge-label').boundingBox())!
  const ponta = (await page.locator('g.edge polygon').boundingBox())!
  expect(ponta.x - (texto.x + texto.width), 'linha visível entre o texto e a ponta').toBeGreaterThan(4)
})

test.describe('ERR-007 ao voltar para a janela, com o disco lento,', () => {
  test.beforeEach(async ({ page }) => {
    await abrir(page, { 'Destino/': '', 'solto.md': FLUXO })
    await page.evaluate(() => {
      const original = FileSystemFileHandle.prototype.getFile
      FileSystemFileHandle.prototype.getFile = async function () {
        await new Promise((r) => setTimeout(r, 400))
        return original.call(this)
      }
    })
  })
  const voltar = () => { window.dispatchEvent(new Event('focus')) } // o app relê a pasta

  test('soltar um item ainda o move', async ({ page }) => {
    await levar(page, linha(page, 'solto'), linha(page, 'Destino'))
    await page.evaluate(voltar)
    await page.mouse.up()
    await expect.poll(() => caminhos(page)).toEqual(['Destino/', 'Destino/solto.md'])
  })

  test('clicar num arquivo ainda o abre', async ({ page }) => {
    await page.evaluate(voltar)
    await linha(page, 'solto').locator('.name').click()
    await expect(page.locator('.crumbs')).toHaveText('solto.md')
  })
})

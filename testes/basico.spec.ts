import { abrir, disco, expect, FLUXO, linha, responder, test } from './apoio.ts'

/* O caminho que todo mundo usa: se algo aqui quebrar, a atualização não sai. */

test('cria pasta e fluxograma, desenha pelo teclado, grava e reabre', async ({ page }) => {
  await abrir(page)
  await page.locator('.create').getByRole('button', { name: 'Pasta' }).click()
  await responder(page, 'Google Ads')
  await page.locator('.create').getByRole('button', { name: 'Fluxo' }).click()
  await responder(page, 'Campanha')
  await expect(page.locator('.stage')).toBeVisible()
  await page.keyboard.press('Alt+KeyI')
  await page.keyboard.type('Começo')
  await page.keyboard.press('Alt+KeyP')
  await page.keyboard.type('Criar anúncio')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await disco(page))['Google Ads/Campanha.md']).toMatch(/"Começo"[^]*"Criar anúncio"[^]*n1 --> n2/)
  await expect(page.locator('.status')).toHaveText('Salvo')

  await page.reload()
  await expect(page.locator('.crumbs')).toHaveText('Google Ads / Campanha.md')
  await expect(page.locator('.node')).toHaveCount(2)
})

test('escreve uma nota e troca de arquivo sem perder o texto', async ({ page }) => {
  await abrir(page, { 'fluxo.md': FLUXO, 'ideias.md': '# Ideias\n' })
  await linha(page, 'ideias').locator('.name').click()
  await page.getByRole('textbox', { name: 'Texto em Markdown' }).fill('# Ideias\n\nlembrar disto')
  await linha(page, 'fluxo').locator('.name').click() // antes do salvamento automático
  await expect(page.locator('.node')).toHaveCount(1)
  expect((await disco(page))['ideias.md']).toBe('# Ideias\n\nlembrar disto')
})

test('renomeia a pasta do arquivo aberto e depois a exclui', async ({ page }) => {
  await abrir(page, { 'Projeto/a.md': FLUXO, 'fica.md': 'x' })
  await linha(page, 'a').locator('.name').click()
  await page.getByRole('button', { name: 'Renomear Projeto' }).click()
  await responder(page, 'Cliente')
  await expect(page.locator('.crumbs')).toHaveText('Cliente / a.md')
  expect(await disco(page)).toEqual({ 'Cliente/': '', 'Cliente/a.md': FLUXO, 'fica.md': 'x' })

  await page.getByRole('button', { name: 'Excluir Cliente' }).click()
  await page.locator('dialog').getByRole('button', { name: 'Excluir' }).click()
  await expect(linha(page, 'Cliente')).toHaveCount(0)
  expect(await disco(page)).toEqual({ 'fica.md': 'x' })
})

test('não cria um arquivo por cima de outro', async ({ page }) => {
  await abrir(page, { 'plano.md': 'original' })
  await page.locator('.create').getByRole('button', { name: 'Nota' }).click()
  await page.getByRole('textbox', { name: 'Nome' }).fill('plano')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toHaveText('Já existe um item com este nome aqui.')
  expect(await disco(page)).toEqual({ 'plano.md': 'original' })
})

test('baixa o quadro como imagem', async ({ page }) => {
  await abrir(page, { 'fluxo.md': FLUXO })
  await linha(page, 'fluxo').locator('.name').click()
  await expect(page.locator('.node')).toHaveCount(1)
  const baixado = page.waitForEvent('download')
  await page.keyboard.press('Alt+KeyG')
  expect((await baixado).suggestedFilename()).toBe('fluxo.png')
})

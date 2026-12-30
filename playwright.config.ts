import { defineConfig } from '@playwright/test'

/* Testes de tela. Usam o Edge já instalado (ou o Chrome, com TRACO_NAVEGADOR=chrome), então nada é baixado. */
const port = 5317 // longe da 5173, a do uso diário

export default defineConfig({
  testDir: 'testes',
  testMatch: '*.spec.ts',
  outputDir: 'node_modules/.cache/testes',
  timeout: 20_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    channel: process.env.TRACO_NAVEGADOR ?? 'msedge',
    locale: 'pt-BR',
    viewport: { width: 1280, height: 800 },
  },
  // a versão compilada, para não disputar com o `npm run dev` que estiver aberto
  webServer: { command: `npx vite build && npx vite preview --port ${port} --strictPort`, port, reuseExistingServer: false },
})

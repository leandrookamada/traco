/* Usado pelos atalhos da área de trabalho (Windows): abre o Traço sem janela de terminal.
 *   node scripts/atalho.mjs           abre o app, ligando o servidor se preciso
 *   node scripts/atalho.mjs --parar   encerra o servidor
 */
import { spawn, spawnSync } from 'node:child_process'
import { openSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
// Sempre a mesma porta: o navegador guarda a permissão da pasta e as preferências por endereço.
const port = process.env.TRACO_PORTA ?? '5173'
const url = `http://localhost:${port}/`
const log = join(tmpdir(), `traco-${port}.log`)

const background = (args, stdio = 'ignore') => {
  const child = spawn(process.execPath, args, { cwd: root, detached: true, windowsHide: true, stdio })
  child.unref()
  return child
}

const running = () =>
  fetch(url, { signal: AbortSignal.timeout(2000) }).then(async (r) => (await r.text()).includes('<title>Traço'), () => false)

async function open() {
  if (!(await running())) {
    const out = openSync(log, 'w')
    const server = background([join(root, 'node_modules/vite/bin/vite.js'), '--port', port, '--strictPort'], ['ignore', out, out])
    let failed = false
    server.on('exit', () => { failed = true })
    const limit = Date.now() + 60_000
    while (!(await running())) {
      if (failed || Date.now() > limit) {
        spawn('notepad.exe', [log], { detached: true, stdio: 'ignore' }).unref()
        return
      }
      await wait(200)
    }
  }
  spawnSync('cmd.exe', ['/c', 'start', '', url], { windowsHide: true })
}

/** Só encerra o processo que ocupa a porta se ele for o Vite desta pasta. */
function stop() {
  const command = `Get-NetTCPConnection -LocalPort $env:TRACO_PORTA -State Listen -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess -Unique |
    ForEach-Object { Get-CimInstance Win32_Process -Filter "ProcessId=$_" } |
    Where-Object { $_.CommandLine -like '*vite.js*' -and $_.CommandLine.Contains($env:TRACO_RAIZ) } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`
  spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
    windowsHide: true, env: { ...process.env, TRACO_PORTA: port, TRACO_RAIZ: root },
  })
}

// A primeira chamada só passa o trabalho para um processo sem janela, para o terminal do atalho fechar na hora.
const mode = process.argv[2]
if (mode === '--fundo') await open()
else if (mode === '--fundo-parar') stop()
else background([fileURLToPath(import.meta.url), mode === '--parar' ? '--fundo-parar' : '--fundo'])

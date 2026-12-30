import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

/* Garante que ERROS.md e os testes andam juntos: erro sem teste, ou com a situação errada, não passa. */

const ler = (nome: string) => readFileSync(new URL(nome, import.meta.url), 'utf8')

test('todo erro de ERROS.md tem um teste, com a situação certa', () => {
  const lista = [...ler('../ERROS.md').matchAll(/^\| (ERR-\d{3}) \| (Aberto|Corrigido) \|/gm)].map((m) => [m[1], m[2]])
  const testes = [...ler('./erros.spec.ts').matchAll(/^test(?:\.describe)?(\.fail)?\('(ERR-\d{3}) /gm)].map((m) => [m[2], m[1] ? 'Aberto' : 'Corrigido'])
  assert.ok(lista.length)
  assert.equal(new Set(lista.map(([id]) => id)).size, lista.length, 'número repetido em ERROS.md')
  const unicos = (pares: string[][]) => [...new Set(pares.map((p) => p.join(' ')))].sort()
  assert.deepEqual(unicos(testes), unicos(lista))
})

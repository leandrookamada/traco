# Erros conhecidos

Todo erro encontrado no Traço entra aqui e ganha um teste, que roda em toda atualização (`npm run verificar` e, no GitHub, a cada envio). Assim, um erro corrigido não volta sem ninguém perceber.

| Nº | Situação | Erro | Onde |
| --- | --- | --- | --- |
| ERR-001 | Corrigido | Arrastar arquivos e pastas no sidebar não movia nada ([issue 1](https://github.com/leandrookamada/traco/issues/1)) | `Sidebar.tsx`, `storage.ts` |
| ERR-002 | Corrigido | A tela inicial piscava antes de abrir a pasta lembrada (`d2458ce`) | `App.tsx` |
| ERR-003 | Corrigido | Esc não desfazia o nó criado por engano (`612cee6`) | `FlowEditor.tsx` |
| ERR-004 | Corrigido | Pontinhos apareciam na logo antes de ela ser escrita (`d2458ce`) | `styles.css` |
| ERR-005 | Corrigido | Uma pasta recolhida voltava aberta ao ser renomeada | `App.tsx` |
| ERR-006 | Aberto | O texto da seta tapa a linha e a ponta quando os nós estão quase alinhados ([issue 3](https://github.com/leandrookamada/traco/issues/3)) | `geometry.ts` |
| ERR-007 | Corrigido | Ao voltar para a janela, clicar ou soltar um item era ignorado enquanto a pasta era relida | `App.tsx` |

## Encontrou um erro?

1. Acrescente uma linha na tabela com o próximo número e a situação `Aberto`.
2. Em `testes/erros.spec.ts`, escreva um teste que repete o erro, com `test.fail('ERR-000 …')`. O fluxo continua verde, porque a falha é esperada.
3. Corrija. O teste passa, e o fluxo acusa que ele não falha mais.
4. Troque `test.fail` por `test` e a situação por `Corrigido`, com o commit.

`npm test` reclama se a tabela e os testes não combinarem.

## Cuidados ao mover arquivos

Erros previstos ao criar o arrastar do sidebar. Cada um tem um teste em `testes/mover.spec.ts`:

| O que pode dar errado | O que deve acontecer |
| --- | --- |
| Já existe um item com o mesmo nome no destino | Nada é sobrescrito e um aviso aparece |
| Soltar uma pasta nela mesma ou numa subpasta sua | Não é aceito: copiar uma pasta para dentro dela não teria fim |
| Soltar o item na pasta em que ele já está | Nada muda |
| A cópia falha no meio (disco cheio, sem permissão) | O original fica intacto e a cópia incompleta é apagada |
| Mover o arquivo aberto com texto ainda não salvo | O texto é gravado antes, e o arquivo continua aberto no novo lugar |
| Mover a pasta onde está o arquivo aberto | O arquivo continua aberto no novo lugar |
| Mover uma pasta recolhida | Ela continua recolhida |
| Clicar num item com um pequeno tremor do mouse | O item abre, sem começar a arrastar |
| Soltar um item em cima de uma nota aberta | Nada é escrito na nota |

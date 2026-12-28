<img src="public/logo.svg" alt="Traço" width="240">

# Traço

Editor web de fluxogramas e notas, feito para usar no teclado. Só React e TypeScript (o Vite serve para rodar e compilar). Não tem banco de dados nem servidor: os arquivos `.md` são gravados direto numa pasta do seu computador.

## Rodar

Precisa do [Node.js](https://nodejs.org) 22.12 ou mais novo e do **Chrome ou Edge** no computador.

```bash
npm install
npm run dev
```

Na tela inicial, escolha a pasta onde ficarão os projetos e aceite a permissão. Firefox e Safari não deixam sites gravarem em pastas; neles o app usa o armazenamento interno do navegador.

## Atalhos principais

| Atalho | O que faz |
| --- | --- |
| Alt + I | Início / Fim |
| Alt + P | Processo |
| Alt + C | Condição (as saídas ganham "Sim" e "Não") |
| Alt + S | Entrada / Saída |
| Alt + B | Banco de dados |
| Alt + U | Subprocesso |
| Alt + R | Preparação |
| Alt + O | Conector |
| Alt + N | Nota no quadro |
| Ctrl + C / X / V | Copia, recorta e cola nós e notas, também entre fluxogramas |
| Alt + J | Agrupa os nós selecionados (`subgraph`) |
| Alt + K | Desfaz o grupo selecionado ou tira o nó do grupo |
| Alt + V | Alterna entre vertical e horizontal e reorganiza |
| Alt + G | Baixa o quadro como PNG |
| Ctrl + Alt + P / F / N | Nova pasta / fluxograma / arquivo de notas |

O nó novo já sai ligado ao nó selecionado. Criou o nó errado? Aperte Esc antes de escrever e ele é desfeito. Para apagar um nó, clique nele com o botão direito ou use Delete. Para mexer em vários de uma vez, arraste numa área em branco: o que ficar dentro vira um bloco, que você move ou apaga junto. O quadro se move com a roda do mouse ou arrastando com o botão direito. Para criar um nó solto, aperte Esc com o nó anterior selecionado, fora do campo de texto. A lista completa está no botão **Atalhos**, onde também dá para trocar as combinações.

Na lista de arquivos, arraste um arquivo ou uma pasta até outra pasta para mover, ou até o nome da pasta principal para tirar das subpastas. Os arquivos mudam de lugar de verdade no computador.

## Formato do arquivo

O fluxograma é um bloco [Mermaid](https://mermaid.js.org), que o GitHub e o Obsidian mostram como desenho. As posições vão em comentários do Mermaid (`%% @pos n1 0 120`) e as notas do quadro ficam no fim do arquivo, em Markdown.

Fluxogramas com recursos que o quadro não desenha (como uma seta ligada a um grupo inteiro) abrem como texto, para nada se perder.

## Imagem

Os botões **PNG** e **SVG** baixam o quadro inteiro nas cores do tema atual. No SVG, o texto das notas só aparece em navegadores; para Word, Figma e afins, prefira o PNG.

## Código

- `src/md.ts`: lê e grava o Markdown
- `src/storage.ts`: pastas, arquivos e salvamento automático
- `src/geometry.ts`: tamanhos, setas e organização automática
- `src/export.ts`: imagem PNG e SVG
- `src/shortcuts.ts`: atalhos
- `src/motion.ts`: animações do quadro (as demais ficam no fim de `src/styles.css`); respeitam a opção do sistema de reduzir movimento
- `src/components/Logo.tsx`: a marca, também em `public/`
- `src/components/FlowEditor.tsx`: o quadro

## Testes

```bash
npm run verificar
```

Confere os tipos, a leitura e a gravação do Markdown e o app numa janela escondida do Edge (para usar o Chrome, defina `TRACO_NAVEGADOR=chrome`). Os testes usam uma pasta interna do navegador e não tocam nos seus arquivos. O mesmo fluxo roda no GitHub a cada envio.

Todo erro encontrado entra em [ERROS.md](ERROS.md) e ganha um teste em `testes/erros.spec.ts`.

## Licença

[MIT](LICENSE)

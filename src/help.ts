import type { NodeType } from './model.ts'

/** Ajuda da barra de criação: para que serve, um texto de amostra e um exemplo de uso. */
export const HELP: Record<NodeType | 'nota', { about: string; sample: string; use: string }> = {
  inicio: {
    about: 'Marca onde o fluxo começa e onde ele termina.',
    sample: 'Pedido recebido',
    use: 'Comece com “Pedido recebido” e termine com “Pedido entregue”.',
  },
  processo: {
    about: 'Uma ação ou tarefa feita por alguém ou pelo sistema.',
    sample: 'Separar os produtos',
    use: 'Coloque um passo por nó, começando com um verbo: “Separar os produtos”.',
  },
  decisao: {
    about: 'Uma pergunta que divide o caminho. As saídas ganham “Sim” e “Não”.',
    sample: 'Tem em estoque?',
    use: '“Sim” leva a “Separar os produtos” e “Não” leva a “Avisar o cliente”.',
  },
  dados: {
    about: 'Uma informação que entra no fluxo ou sai dele.',
    sample: 'Endereço de entrega',
    use: 'Entrada: o “Endereço de entrega” que o cliente informa. Saída: a “Nota fiscal”.',
  },
  banco: {
    about: 'O lugar onde os dados ficam guardados para consultar depois.',
    sample: 'Pedidos',
    use: 'Ligue o processo “Salvar o pedido” ao banco “Pedidos”.',
  },
  subprocesso: {
    about: 'Um conjunto de passos detalhado em outro fluxograma.',
    sample: 'Fazer a entrega',
    use: 'Deixe só “Fazer a entrega” aqui e desenhe as etapas dela em outro arquivo.',
  },
  preparacao: {
    about: 'Um ajuste necessário antes de o próximo passo começar.',
    sample: 'Definir 3 tentativas',
    use: 'Coloque “Definir 3 tentativas” antes do processo “Cobrar o cartão”.',
  },
  conector: {
    about: 'Continua o fluxo em outro ponto do quadro, sem uma seta longa.',
    sample: 'A',
    use: 'Escreva “A” onde o caminho para e outro “A” onde ele continua.',
  },
  nota: {
    about: 'Um texto livre em Markdown, fora do fluxo, para lembretes e explicações.',
    sample: 'Confirmar o prazo com a equipe',
    use: 'Selecione um nó antes de criar, e a nota aparece ao lado dele.',
  },
}

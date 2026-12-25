/**
 * Os 30 pedidos da avaliação: 15 criações, três de cada tipo, 9 mudanças e
 * 6 perguntas, escritos como uma pessoa escreveria. As conferências automáticas
 * pegam só o que é objetivo; a qualidade é lida no relatório.
 */

/** Contexto do projeto usado em todos os pedidos. */
export const CONTEXT = [
  { kind: "REQUIREMENT", text: "O cliente paga com Pix ou cartão." },
  { kind: "REQUIREMENT", text: "O cliente acompanha o pedido pelo celular." },
  { kind: "CONSTRAINT", text: "Dados de cartão nunca passam pelos nossos servidores. O pagamento é sempre feito por um gateway externo." },
  { kind: "CONSTRAINT", text: "A equipe tem três pessoas e não quer operar muitos serviços." },
  { kind: "DECISION", text: "O banco de dados é PostgreSQL." },
  { kind: "NOTE", text: "Em datas promocionais o volume de pedidos cresce dez vezes." },
];

const n = (id, kind, label, parent_id = "", props = {}) => ({
  id, kind, label, parent_id, props: Object.entries(props).map(([key, value]) => ({ key, value })),
});
const e = (source, target, label = "", props = {}) => ({
  source, target, label, props: Object.entries(props).map(([key, value]) => ({ key, value })),
});

/** Diagramas que já existem no projeto. */
export const DIAGRAMS = {
  compra: {
    name: "Compra", type: "flowchart",
    nodes: [n("a", "flow.start", "Início"), n("b", "flow.task", "Montar carrinho"), n("c", "flow.decision", "Tem estoque?"), n("d", "flow.task", "Cobrar"), n("f", "flow.end", "Pedido criado"), n("g", "flow.end", "Avisar falta")],
    edges: [e("a", "b"), e("b", "c"), e("c", "d", "sim"), e("c", "g", "não"), e("d", "f")],
  },
  loja: {
    name: "Arquitetura da loja", type: "architecture",
    nodes: [n("u", "arch.person", "Cliente"), n("w", "arch.client", "Site"), n("api", "arch.service", "API da loja"), n("pg", "arch.database", "Banco da loja", "", { technology: "PostgreSQL" }), n("gw", "arch.external", "Gateway de pagamento")],
    edges: [e("u", "w", "compra"), e("w", "api", "envia pedidos", { protocol: "HTTPS" }), e("api", "pg", "grava"), e("w", "pg", "lê produtos"), e("api", "gw", "envia número do cartão")],
  },
  login: {
    name: "Login", type: "sequence",
    nodes: [n("p", "seq.actor", "Pessoa"), n("s", "seq.participant", "Site"), n("a", "seq.participant", "API"), n("b", "seq.participant", "Banco")],
    edges: [e("p", "s", "Informa e-mail e senha"), e("s", "a", "Envia credenciais"), e("a", "b", "Busca conta"), e("b", "a", "Conta", { message: "reply" }), e("a", "s", "Sessão", { message: "reply" })],
  },
  ideias: {
    name: "Ideias de crescimento", type: "mindmap",
    nodes: [n("r", "mind.topic", "Crescimento"), n("a", "mind.topic", "Aquisição"), n("b", "mind.topic", "Retenção"), n("c", "mind.topic", "Indicação")],
    edges: [e("r", "a"), e("r", "b"), e("a", "c")],
  },
};

const create = (text, type, mentions = []) => ({ kind: "create", text, type, mentions });
const change = (text, on, expected = {}) => ({ kind: "change", text, on, ...expected });
const question = (text, on, mentions = []) => ({ kind: "question", text, on, mentions });

export const CASES = [
  create("Crie um fluxo de cadastro com confirmação por e-mail, incluindo link vencido", "flowchart", [/e-?mail/i, /venc|expir/i]),
  create("preciso do fluxo de devolução de um produto, desde o pedido do cliente até o reembolso", "flowchart", [/reembols/i]),
  create("Desenhe o fluxo de publicação de uma nova versão do sistema, com testes, aprovação e volta para a versão anterior se der erro", "flowchart", [/test/i, /aprov/i, /vers[aã]o anterior|revert|voltar|rollback/i]),
  create("Desenhe a arquitetura da loja com uma fila para aguentar os picos de pedidos", "architecture", [/fila/i, /gateway|pagamento/i]),
  create("Monte a arquitetura de um serviço de notificações por e-mail, SMS e push", "architecture", [/sms/i, /push/i]),
  create("arquitetura simples pra um app de agendamento de barbearia, só o essencial", "architecture"),
  create("Crie o diagrama de infraestrutura para rodar a loja com alta disponibilidade", "infrastructure", [/balance/i, /postgres|banco/i]),
  create("Infraestrutura barata para começar, com um servidor só, backup e domínio com HTTPS", "infrastructure", [/backup|c[oó]pia/i]),
  create("Desenhe uma rede com parte pública e parte privada, com o banco sem acesso direto da internet", "infrastructure", [/p[uú]blic/i, /privad/i]),
  create("Faça um mapa mental dos riscos deste projeto", "mindmap"),
  create("mapa mental com tudo que precisa estar pronto pro lançamento da loja", "mindmap"),
  create("Organize em um mapa mental os tipos de teste que deveríamos ter", "mindmap", [/unit/i, /integra/i]),
  create("Faça a sequência de um pagamento com cartão pelo gateway externo, com a confirmação chegando depois", "sequence", [/gateway/i, /confirma/i]),
  create("Sequência de um pagamento com Pix, da geração do QR code até o pedido confirmado", "sequence", [/pix|qr/i]),
  create("Mostre passo a passo como o cliente recupera a senha", "sequence", [/senha/i]),

  change("Acrescente o que acontece quando o pagamento é recusado", "compra", { adds: /recus|negad|falh|tentar/i, keeps: 5 }),
  change("Renomeie Cobrar para Cobrar pelo gateway", "compra", { sets: /^Cobrar pelo gateway$/i, keeps: 5, maxItems: 1 }),
  change("Remova o aviso de falta e, no lugar, deixe a pessoa entrar em uma lista de espera", "compra", { adds: /espera/i, removes: "Avisar falta" }),
  change("Coloque um cache para a leitura de produtos", "loja", { adds: /cache/i, keeps: 5 }),
  change("Corrija o que estiver errado nesta arquitetura", "loja"),
  change("Separe em uma fronteira o que é nosso do que é externo", "loja", { adds: /./, keeps: 5 }),
  change("Falta a verificação da senha e a resposta de credencial inválida. Inclua.", "login", { adds: /inv[aá]lid|incorret|recus/i, keeps: 4 }),
  change("Indicação deveria ficar dentro de Retenção", "ideias", { keeps: 4, maxItems: 2 }),
  change("Adicione três ideias em cada ramo principal", "ideias", { adds: /./, keeps: 4 }),

  question("Explique este diagrama para alguém que acabou de entrar na equipe", "compra", [/estoque/i]),
  question("Tem algo aqui que contraria o que a gente já decidiu?", "loja", [/cart[aã]o/i]),
  question("O que acontece com esta arquitetura em uma data promocional?", "loja", [/pico|dez vezes|10 ?x|10 vezes|volume/i]),
  question("Vale a pena dividir a API em microsserviços?", "loja", [/tr[eê]s pessoas|equipe|time/i]),
  question("Este login está seguro? O que falta?", "login", [/senha|tentativ|hash/i]),
  question("Quais diagramas já temos e o que falta documentar?", null, [/Compra/i, /Login/i]),
];

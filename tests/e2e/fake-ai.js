import { startFakeAnthropic } from "../support/fake-anthropic.js";

/** Respostas combinadas com `ai.spec.js`, escolhidas pelo texto do pedido. */

const node = (id, kind, label, props = []) => ({ id, kind, label, parent_id: "", props });
const edge = (source, target, label = "") => ({ source, target, label, props: [] });

const signUpFlow = {
  name: "Cadastro",
  type: "flowchart",
  summary: "Montei o cadastro com confirmação por e-mail. Supus que o link vale por 24 horas.",
  nodes: [
    node("inicio", "flow.start", "Início"),
    node("dados", "flow.task", "Preencher dados"),
    node("valido", "flow.decision", "Dados válidos?"),
    node("email", "flow.task", "Enviar confirmação", [{ key: "description", value: "Link válido por 24 horas." }]),
    node("fim", "flow.end", "Conta criada"),
  ],
  edges: [edge("inicio", "dados"), edge("dados", "valido"), edge("valido", "email", "sim"), edge("valido", "dados", "não"), edge("email", "fim")],
};

function changes(content) {
  const text = content.map((block) => block.text ?? "").join("\n");
  const diagram = JSON.parse(text.match(/<diagrama_aberto>(.*)<\/diagrama_aberto>/)[1]);
  const [email, end] = ["Enviar confirmação", "Conta criada"].map((label) => diagram.nodes.find((item) => item.label === label));
  const link = diagram.edges.find((item) => item.source === email.id && item.target === end.id);
  return {
    diagram_id: diagram.id,
    summary: "Acrescentei a espera pela confirmação e renomeei o envio.",
    add_nodes: [node("espera", "flow.decision", "Confirmou em 24 h?"), node("expira", "flow.end", "Cadastro expirado")],
    update_nodes: [{ id: email.id, set: [{ key: "label", value: "Enviar link" }] }],
    remove_nodes: [],
    add_edges: [
      { ...edge(email.id, "espera"), after: "" },
      { ...edge("espera", end.id, "sim"), after: "" },
      { ...edge("espera", "expira", "não"), after: "" },
    ],
    update_edges: [],
    remove_edges: [link.id],
  };
}

function rules(content) {
  const text = content.map((block) => block.text ?? "").join("\n");
  const diagram = JSON.parse(text.match(/<diagrama_aberto>(.*)<\/diagrama_aberto>/)[1]);
  const idOf = (label) => diagram.nodes.find((item) => item.label === label).id;
  const none = { kind: "none", value: "" };
  const between = (source, target) => diagram.edges.find((item) => item.source === idOf(source) && item.target === idOf(target)).id;
  return {
    diagram_id: diagram.id,
    summary: "O início pede a idade, e só maiores de 18 seguem para a confirmação.",
    nodes: [{ id: idOf("Início"), inputs: [{ name: "idade", type: "number", required: true }], validations: [], transforms: [] }],
    edges: [{
      id: between("Dados válidos?", "Enviar confirmação"), on: "success", order: 0, match: "all",
      conditions: [{ field: "idade", op: "gte", value: { kind: "number", value: "18" }, up_to: none }],
    }],
  };
}

await startFakeAnthropic(({ messages }) => {
  const { content } = messages.at(-1);
  const request = content.at(-1).text ?? "";
  if (content.at(-1).type === "tool_result") {
    const [{ ref }] = JSON.parse(content.at(-1).content).trechos;
    return { text: `O estorno acontece em até **7 dias úteis** [[${ref}]].` };
  }
  if (request.startsWith("Consulte")) return { tools: [{ name: "search_documents", input: { query: "prazo de estorno", document_id: "" } }] };
  if (request.startsWith("Crie")) return { tools: [{ name: "propose_new_diagram", input: signUpFlow }] };
  if (request.startsWith("Mude")) return { tools: [{ name: "propose_diagram_changes", input: changes(content) }] };
  if (request.startsWith("Defina")) return { tools: [{ name: "propose_simulation_rules", input: rules(content) }] };
  if (request.startsWith("Escreva muito")) return { text: "Uma resposta bem longa. ".repeat(400), delay: 30 };
  if (request.startsWith("Falhe")) return { status: 500 };
  return {
    text: "O fluxo cobre o caminho principal. Dois pontos merecem atenção:\n\n- **Reenvio**: não há como pedir outro link.\n- **Limite**: nada impede tentativas seguidas.\n\nQuer que eu proponha esses dois ajustes?",
    delay: 5,
  };
}, Number(process.env.FAKE_AI_PORT));

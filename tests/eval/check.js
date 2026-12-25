import { applyOperations } from "#src/domain/diagrams/operations.js";
import { TYPES, kindOf } from "#src/domain/diagrams/types.js";

/** O que dá para conferir sem opinião. Lista vazia quer dizer que passou. @param {any} answer @returns {string[]} */
export function check(answer) {
  const { kind, status, errorCode, diagram, before, proposalType, reply, mentions = [] } = answer;
  if (status !== "DONE") return [`a resposta falhou: ${errorCode ?? status}`];
  /** @type {string[]} */
  const problems = [];
  const expect = (/** @type {unknown} */ ok, /** @type {string} */ problem) => void (ok || problems.push(problem));
  if (!reply.trim()) problems.push("sem texto para a pessoa");

  if (kind === "question") {
    expect(!diagram, "propôs uma mudança em vez de responder");
    for (const pattern of mentions) expect(pattern.test(reply), `a resposta não cita ${pattern}`);
    return problems;
  }
  if (!diagram) return [...problems, "não entregou proposta"];
  problems.push(...structure(diagram));
  const text = [answer.proposalName, reply, ...[...diagram.nodes, ...diagram.edges].flatMap((/** @type {any} */ item) => [item.label, ...Object.values(item.props)])].join("\n");

  if (kind === "create") {
    expect(proposalType === answer.type, `criou ${proposalType}, não ${answer.type}`);
    expect(diagram.nodes.length >= 3 && diagram.nodes.length <= 40, `${diagram.nodes.length} elementos`);
    for (const pattern of mentions) expect(pattern.test(text), `o diagrama não cita ${pattern}`);
    return problems;
  }

  expect(answer.items.length > 0 && proposalType === before.type, "não mudou o diagrama aberto");
  const old = new Map(before.nodes.map((/** @type {any} */ node) => [node.id, node]));
  const kept = diagram.nodes.filter((/** @type {any} */ node) => old.has(node.id));
  const isNew = (/** @type {any} */ list) => (/** @type {any} */ item) => !list.some((/** @type {any} */ other) => other.id === item.id);
  const added = [...diagram.nodes.filter(isNew(before.nodes)), ...diagram.edges.filter(isNew(before.edges))];
  if (answer.adds) expect(added.some((/** @type {any} */ { label }) => answer.adds.test(label)), `não acrescentou nada com ${answer.adds}`);
  if (answer.sets) expect(kept.some((/** @type {any} */ { label }) => answer.sets.test(label)), `nenhum rótulo ficou ${answer.sets}`);
  if (answer.removes) expect(!diagram.nodes.some((/** @type {any} */ { label }) => label === answer.removes), `não removeu ${answer.removes}`);
  if (answer.keeps) expect(kept.length >= answer.keeps, `removeu o que não foi pedido: sobraram ${kept.length} de ${before.nodes.length}`);
  if (answer.maxItems) expect(answer.items.length <= answer.maxItems, `mudou ${answer.items.length} itens para um pedido pequeno`);
  return problems;
}

/** @param {any} diagram */
function structure(diagram) {
  /** @type {string[]} */
  const problems = [];
  const { nodes, edges, type } = diagram;
  // Aplicar nada ainda confere o diagrama contra as regras do tipo.
  applyOperations(diagram, []);
  const touching = (/** @type {string} */ id) => edges.filter((/** @type {any} */ edge) => edge.source === id || edge.target === id);
  const loose = nodes.filter((/** @type {any} */ node) => !kindOf(type, node.kind)?.container && nodes.length > 1 && touching(node.id).length === 0);
  if (loose.length) problems.push(`elementos sem conexão: ${loose.map((/** @type {any} */ { label }) => label).join(", ")}`);
  if (type === "flowchart") {
    const count = (/** @type {string} */ kind) => nodes.filter((/** @type {any} */ node) => node.kind === kind).length;
    if (count("flow.start") !== 1) problems.push(`${count("flow.start")} inícios`);
    if (count("flow.end") === 0) problems.push("nenhum fim");
    for (const node of nodes.filter((/** @type {any} */ item) => item.kind === "flow.decision")) {
      const outputs = edges.filter((/** @type {any} */ edge) => edge.source === node.id);
      if (outputs.length < 2) problems.push(`a decisão “${node.label}” tem só ${outputs.length} saída`);
      if (outputs.some((/** @type {any} */ { label }) => !label)) problems.push(`a decisão “${node.label}” tem saída sem rótulo`);
    }
  }
  if (TYPES[/** @type {keyof typeof TYPES} */ (type)].tree) {
    const roots = nodes.filter((/** @type {any} */ node) => !edges.some((/** @type {any} */ edge) => edge.target === node.id));
    if (roots.length !== 1) problems.push(`${roots.length} tópicos centrais`);
  }
  return problems;
}

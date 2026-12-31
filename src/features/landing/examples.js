import { diagramSchema, emptyDiagram } from "#src/domain/diagrams/schema.js";
import { kindOf } from "#src/domain/diagrams/types.js";

/** Diagramas de exemplo da página inicial: a mesma loja, em cada tipo. */

/** @typedef {import("#src/domain/diagrams/schema.js").Diagram} Diagram */

/**
 * @param {import("#src/domain/diagrams/types.js").DiagramType} type
 * @param {[id: string, kind: string, label: string, x: number, y: number, extra?: Record<string, unknown>][]} nodes
 * @param {[source: string, target: string, label?: string, extra?: Record<string, unknown>][]} edges
 */
const draw = (type, nodes, edges) =>
  diagramSchema.parse({
    ...emptyDiagram(type),
    nodes: nodes.map(([id, kind, label, x, y, extra]) => ({ id, kind, label, position: { x, y }, size: kindOf(type, kind)?.size, ...extra })),
    edges: edges.map(([source, target, label = "", extra], i) => ({ id: `${i}-${source}-${target}`, source, target, label, ...extra })),
  });

const SHIPPING = 20;
const LIMIT = 1000;

/** @type {Record<string, [wide: [number, number], tall: [number, number]]>} */
const PLACES = {
  recebido: [[0, 34], [20, 0]],
  frete: [[180, 24], [0, 100]],
  limite: [[410, 0], [-10, 220]],
  gerente: [[680, 30], [220, 400]],
  cobrar: [[420, 190], [0, 400]],
  outro: [[680, 196], [220, 530]],
  pago: [[440, 330], [20, 530]],
};

/** Compra com aprovação acima do limite e um caminho para o cartão recusado. @param {boolean} tall em pé, para telas estreitas */
function purchase(tall) {
  const at = (/** @type {string} */ id) => PLACES[id][tall ? 1 : 0];
  const behavior = { inputs: [], validations: [], transforms: [] };
  const end = { size: { width: 160, height: 60 } };
  return draw(
    "flowchart",
    [
      ["recebido", "flow.start", "Pedido recebido", ...at("recebido"), { behavior: { ...behavior, inputs: [{ name: "pedido.valor", type: "number", required: true }] } }],
      ["frete", "flow.task", "Somar o frete", ...at("frete"), { behavior: { ...behavior, transforms: [{ target: "total", op: "add", a: { ref: "pedido.valor" }, b: { value: SHIPPING } }] } }],
      ["limite", "flow.decision", "Total acima de 1.000?", ...at("limite")],
      ["cobrar", "flow.task", "Cobrar cartão", ...at("cobrar")],
      ["pago", "flow.end", "Pedido pago", ...at("pago")],
      ["gerente", "flow.end", "Aprovação do gerente", ...at("gerente"), end],
      ["outro", "flow.end", "Pedir outro cartão", ...at("outro"), end],
    ],
    [
      ["recebido", "frete"],
      ["frete", "limite"],
      ["limite", "gerente", "sim", { behavior: { on: "success", order: 0, when: { match: "all", conditions: [{ field: "total", op: "gt", value: { value: LIMIT }, upTo: null }] } } }],
      ["limite", "cobrar", "não"],
      ["cobrar", "pago"],
      ["cobrar", "outro", "erro", { behavior: { on: "failure", order: 0, when: null } }],
    ],
  );
}
export const PURCHASE = { wide: purchase(false), tall: purchase(true) };

const inside = (/** @type {string} */ parentId) => ({ parentId });

/** @type {Record<"architecture" | "sequence" | "infrastructure" | "mindmap", Diagram>} */
export const VIEWS = {
  architecture: draw(
    "architecture",
    [
      ["nuvem", "arch.boundary", "Nuvem", 250, 0, { size: { width: 520, height: 330 } }],
      ["loja", "arch.client", "Loja web", 0, 66],
      ["pedidos", "arch.service", "Pedidos", 40, 66, inside("nuvem")],
      ["banco", "arch.database", "Banco de pedidos", 310, 54, inside("nuvem")],
      ["fila", "arch.queue", "Fila de cobrança", 35, 220, inside("nuvem")],
      ["cobranca", "arch.service", "Cobrança", 305, 220, inside("nuvem")],
      ["gateway", "arch.external", "Gateway de cartão", 555, 400],
    ],
    [["loja", "pedidos"], ["pedidos", "banco"], ["pedidos", "fila"], ["fila", "cobranca"], ["cobranca", "gateway", "cobra"]],
  ),
  sequence: draw(
    "sequence",
    [
      ["cliente", "seq.actor", "Cliente", 0, 0],
      ["loja", "seq.participant", "Loja web", 240, 0],
      ["pedidos", "seq.participant", "Pedidos", 480, 0],
      ["gateway", "seq.participant", "Gateway de cartão", 720, 0],
    ],
    [
      ["cliente", "loja", "confirma a compra", { props: { order: 1, message: "sync" } }],
      ["loja", "pedidos", "cria o pedido", { props: { order: 2, message: "sync" } }],
      ["pedidos", "gateway", "cobra o cartão", { props: { order: 3, message: "sync" } }],
      ["gateway", "pedidos", "autorizado", { props: { order: 4, message: "reply" } }],
      ["pedidos", "loja", "pedido pago", { props: { order: 5, message: "reply" } }],
      ["pedidos", "cliente", "envia o recibo", { props: { order: 6, message: "async" } }],
    ],
  ),
  infrastructure: draw(
    "infrastructure",
    [
      ["rede", "infra.network", "Rede privada", 250, 0, { size: { width: 720, height: 330 } }],
      ["firewall", "infra.firewall", "Borda", 0, 129],
      ["balanceador", "infra.balancer", "Entrada", 30, 129, inside("rede")],
      ["um", "infra.container", "Pedidos 1", 270, 60, inside("rede")],
      ["dois", "infra.container", "Pedidos 2", 270, 200, inside("rede")],
      ["banco", "infra.database", "Banco de pedidos", 520, 117, { ...inside("rede"), props: { technology: "PostgreSQL" } }],
    ],
    [["firewall", "balanceador", "443"], ["balanceador", "um"], ["balanceador", "dois"], ["um", "banco"], ["dois", "banco"]],
  ),
  mindmap: draw(
    "mindmap",
    [
      ["loja", "mind.topic", "Loja virtual", 0, 140],
      ["compra", "mind.topic", "Compra", 260, 40],
      ["operacao", "mind.topic", "Operação", 260, 240],
      ["carrinho", "mind.topic", "Carrinho", 520, 0],
      ["pagamento", "mind.topic", "Pagamento", 520, 80],
      ["estoque", "mind.topic", "Estoque", 520, 200],
      ["entrega", "mind.topic", "Entrega", 520, 280],
      ["recusa", "mind.topic", "Cartão recusado", 780, 40],
      ["pix", "mind.topic", "Pix", 780, 120],
    ],
    [["loja", "compra"], ["loja", "operacao"], ["compra", "carrinho"], ["compra", "pagamento"], ["operacao", "estoque"], ["operacao", "entrega"], ["pagamento", "recusa"], ["pagamento", "pix"]],
  ),
};

import { z } from "zod";
import { reject } from "./rules.js";
import { nextOrder, orderedMessages } from "./sequence.js";
import { DIAGRAM_TYPES, TYPES, kindOf } from "./types.js";

/**
 * Contrato das propostas da IA. O modelo descreve o que muda, sem posições, e
 * este módulo converte para as operações do editor.
 *
 * O modo estrito da API não aceita objetos de chaves livres e recusa esquemas
 * complexos. Por isso não há campos opcionais nem nulos: propriedades são listas
 * de chave e valor, e texto vazio quer dizer "nenhum". Os tamanhos são conferidos
 * depois, por `operationsSchema`.
 */

/** @typedef {import("./schema.js").Diagram} Diagram */
/** @typedef {import("./schema.js").Operation} Operation */
/** @typedef {import("./types.js").DiagramType} DiagramType */

const KINDS = /** @type {[string, ...string[]]} */ (DIAGRAM_TYPES.flatMap((type) => Object.keys(TYPES[type].kinds)));
/** @template {[string, ...string[]]} K @param {K} keys */
const pairs = (keys) => z.array(z.strictObject({ key: z.enum(keys), value: z.string() }));

const NODE_PROPS = /** @type {const} */ (["technology", "address", "description"]);
const EDGE_PROPS = /** @type {const} */ (["protocol", "message", "description"]);

const newNode = z.strictObject({
  id: z.string(),
  kind: z.enum(KINDS),
  label: z.string(),
  parent_id: z.string(),
  props: pairs([...NODE_PROPS]),
});
const newEdge = z.strictObject({
  source: z.string(),
  target: z.string(),
  label: z.string(),
  props: pairs([...EDGE_PROPS]),
});

export const newDiagramProposal = z.strictObject({
  name: z.string(),
  type: z.enum(DIAGRAM_TYPES),
  summary: z.string(),
  nodes: z.array(newNode),
  edges: z.array(newEdge),
});

export const changesProposal = z.strictObject({
  diagram_id: z.string(),
  summary: z.string(),
  add_nodes: z.array(newNode),
  update_nodes: z.array(z.strictObject({ id: z.string(), set: pairs(["label", "kind", "parent_id", ...NODE_PROPS]) })),
  remove_nodes: z.array(z.string()),
  add_edges: z.array(newEdge.extend({ after: z.string() })),
  update_edges: z.array(z.strictObject({ id: z.string(), set: pairs(["label", "source", "target", "after", ...EDGE_PROPS]) })),
  remove_edges: z.array(z.string()),
});

/** @typedef {z.output<typeof newDiagramProposal>} NewDiagramProposal */
/** @typedef {z.output<typeof changesProposal>} ChangesProposal */

/** Valor de `after` para uma mensagem que passa a ser a primeira. */
export const FIRST = "inicio";

/** @param {NewDiagramProposal} proposal @returns {Omit<ChangesProposal, "diagram_id">} */
export const asChanges = ({ summary, nodes, edges }) => ({
  summary,
  add_nodes: nodes,
  add_edges: edges.map((edge) => ({ ...edge, after: "" })),
  update_nodes: [],
  remove_nodes: [],
  update_edges: [],
  remove_edges: [],
});

/** @param {{ key: string, value: string }[]} pairs @returns {Partial<Record<string, string>>} */
const valuesOf = (pairs) => Object.fromEntries(pairs.map(({ key, value }) => [key, value.trim()]));

/** Só as propriedades que o tipo tem. Vazio apaga. @param {readonly import("./types.js").PropField[]} fields @param {Partial<Record<string, string>>} values */
function propsPatch(fields, values) {
  /** @type {Record<string, string | number | null>} */
  const patch = {};
  for (const { key, options } of fields) {
    const value = values[key];
    if (value === undefined || (value && options && !options.includes(value))) continue;
    patch[key] = value || null;
  }
  return patch;
}

/** @param {readonly import("./types.js").PropField[]} fields @param {{ key: string, value: string }[]} pairs @returns {Record<string, string | number>} */
const newProps = (fields, pairs) =>
  Object.fromEntries(Object.entries(propsPatch(fields, valuesOf(pairs))).flatMap(([key, value]) => (value === null ? [] : [[key, value]])));

/**
 * Converte a proposta em operações, ainda sem posições úteis. Só a estrutura:
 * `planProposal` cuida do lugar de cada item.
 * @param {Diagram} diagram
 * @param {Omit<ChangesProposal, "diagram_id">} changes
 * @param {(prefix: "n" | "e") => string} newId
 * @returns {Operation[]}
 */
export function toOperations(diagram, changes, newId) {
  const type = TYPES[diagram.type];
  const existing = new Map(diagram.nodes.map((node) => [node.id, node]));
  /** @type {Map<string, string>} */
  const created = new Map();
  for (const { id } of changes.add_nodes) {
    if (existing.has(id) || created.has(id)) reject("DUPLICATE_ID", id);
    created.set(id, newId("n"));
  }
  /** @param {string} id */
  const nodeId = (id) => created.get(id) ?? (existing.has(id) ? id : reject("UNKNOWN_NODE", id));
  const origin = { x: 0, y: 0 };

  /** @type {Operation[]} */
  const operations = [];
  for (const node of parentsFirst(changes.add_nodes)) {
    const definition = kindOf(diagram.type, node.kind) ?? reject("UNKNOWN_KIND", node.id);
    operations.push({
      op: "node.add",
      node: {
        id: nodeId(node.id),
        kind: node.kind,
        label: node.label.trim(),
        position: origin,
        size: definition.size,
        parentId: node.parent_id ? nodeId(node.parent_id) : null,
        props: newProps(type.nodeFields, node.props),
        linkedDiagramId: null,
      },
    });
  }
  for (const update of changes.update_nodes) {
    const node = existing.get(update.id) ?? reject("UNKNOWN_NODE", update.id);
    const { kind, label, parent_id: parent, ...values } = valuesOf(update.set);
    const props = propsPatch(type.nodeFields, values);
    const patch = {
      ...(kind && kind !== node.kind && { kind }),
      ...(label !== undefined && label !== node.label && { label }),
      ...(Object.keys(props).length > 0 && { props }),
    };
    if (Object.keys(patch).length) operations.push({ op: "node.update", id: node.id, patch });
    if (parent === undefined) continue;
    const parentId = parent === "" ? null : nodeId(parent);
    if (parentId !== node.parentId) operations.push({ op: "node.setParent", id: node.id, parentId, position: node.position });
  }

  const edges = new Map(diagram.edges.map((edge) => [edge.id, edge]));
  /** @param {string} id */
  const edgeId = (id) => (edges.has(id) ? id : reject("UNKNOWN_EDGE", id));
  for (const id of changes.remove_edges) operations.push({ op: "edge.remove", id: edgeId(id) });

  const place = createOrder(diagram);
  for (const update of changes.update_edges) {
    const edge = edges.get(edgeId(update.id));
    if (!edge) continue;
    const { label, source, target, after, ...values } = valuesOf(update.set);
    const props = propsPatch(type.edgeFields, values);
    if (type.ordered && after !== undefined) props.order = place(edge.id, after);
    const patch = {
      ...(source && nodeId(source) !== edge.source && { source: nodeId(source) }),
      ...(target && nodeId(target) !== edge.target && { target: nodeId(target) }),
      ...(label !== undefined && label !== edge.label && { label }),
      ...(Object.keys(props).length > 0 && { props }),
    };
    if (Object.keys(patch).length) operations.push({ op: "edge.update", id: edge.id, patch });
  }
  /** Várias mensagens novas depois da mesma ficam na ordem em que vieram. @type {Map<string, string>} */
  const chained = new Map();
  for (const edge of changes.add_edges) {
    const id = newId("e");
    const props = newProps(type.edgeFields, edge.props);
    if (type.ordered) {
      const after = chained.get(edge.after) ?? edge.after;
      props.order = place(id, after);
      if (edge.after) chained.set(edge.after, id);
      props.message ??= "sync";
    }
    operations.push({
      op: "edge.add",
      edge: { id, source: nodeId(edge.source), target: nodeId(edge.target), label: edge.label.trim(), props },
    });
  }
  // Por último, porque remover um nó leva junto as conexões que sobraram nele.
  for (const id of outermost(diagram, changes.remove_nodes)) operations.push({ op: "node.remove", id });
  return operations;
}

/** @template {{ id: string, parent_id: string }} T @param {T[]} nodes @returns {T[]} */
function parentsFirst(nodes) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  /** @type {Set<T>} */
  const sorted = new Set();
  /** @param {T} node @param {Set<string>} path */
  const visit = (node, path) => {
    if (path.has(node.id)) reject("INVALID_PARENT", node.id);
    const parent = node.parent_id ? byId.get(node.parent_id) : undefined;
    if (parent && !sorted.has(parent)) visit(parent, new Set([...path, node.id]));
    sorted.add(node);
  };
  for (const node of nodes) if (!sorted.has(node)) visit(node, new Set());
  return [...sorted];
}

/** Remover um grupo já remove o que está nele. @param {Diagram} diagram @param {string[]} ids */
function outermost(diagram, ids) {
  const byId = new Map(diagram.nodes.map((node) => [node.id, node]));
  const chosen = new Set(ids);
  return [...chosen].filter((id) => {
    const node = byId.get(id) ?? reject("UNKNOWN_NODE", id);
    for (let parent = node.parentId; parent; parent = byId.get(parent)?.parentId ?? null) {
      if (chosen.has(parent)) return false;
    }
    return true;
  });
}

/** Calcula a ordem de uma mensagem a partir da que vem antes dela. @param {Diagram} diagram */
function createOrder(diagram) {
  const last = nextOrder(diagram);
  const rows = orderedMessages(diagram).map(({ id, props }) => ({ id, order: Number(props.order ?? 0) }));
  /** @param {string} id @param {string} after vazio quer dizer no fim */
  return (id, after) => {
    const current = rows.findIndex((row) => row.id === id);
    if (current !== -1) rows.splice(current, 1);
    let index = rows.length;
    if (after === FIRST) index = 0;
    else if (after) {
      index = rows.findIndex((row) => row.id === after) + 1;
      if (index === 0) reject("UNKNOWN_EDGE", after);
    }
    const before = rows[index - 1]?.order;
    const next = rows[index]?.order;
    const order =
      before === undefined ? (next ?? last + 1) - 1 : next === undefined ? before + 1 : (before + next) / 2;
    rows.splice(index, 0, { id, order });
    return order;
  };
}

/**
 * @typedef {object} ProposalItem o que a pessoa aceita ou recusa: um nó ou uma conexão
 * @property {string} key
 * @property {"add" | "update" | "remove"} change
 * @property {"node" | "edge"} target
 * @property {string} id
 * @property {Operation[]} operations
 * @property {string[]} requires itens sem os quais este não faz sentido
 */

/** Separa as operações por elemento. @param {Operation[]} operations @returns {ProposalItem[]} */
export function itemsOf(operations) {
  /** @type {Map<string, ProposalItem>} */
  const items = new Map();
  /** @param {string | null | undefined} id */
  const added = (id) => (id && items.get(`node:${id}`)?.change === "add" ? [`node:${id}`] : []);
  for (const operation of operations) {
    const target = operation.op.startsWith("node.") ? "node" : "edge";
    const id = "node" in operation ? operation.node.id : "edge" in operation ? operation.edge.id : operation.id;
    const key = `${target}:${id}`;
    const change = operation.op.endsWith(".add") ? "add" : operation.op.endsWith(".remove") ? "remove" : "update";
    const item = items.get(key) ?? { key, change, target, id, operations: [], requires: [] };
    if (change === "remove") item.change = "remove";
    item.operations.push(operation);
    if (operation.op === "node.add") item.requires.push(...added(operation.node.parentId));
    if (operation.op === "node.setParent") item.requires.push(...added(operation.parentId));
    if (operation.op === "edge.add") item.requires.push(...added(operation.edge.source), ...added(operation.edge.target));
    if (operation.op === "edge.update") item.requires.push(...added(operation.patch.source), ...added(operation.patch.target));
    items.set(key, item);
  }
  return [...items.values()];
}

/**
 * Operações dos itens aceitos, sem os que dependem de um item recusado.
 * @param {Operation[]} operations @param {ReadonlySet<string>} [accepted] sem valor, aceita tudo
 */
export function acceptedItems(operations, accepted) {
  const items = itemsOf(operations);
  if (!accepted) return items;
  const kept = new Set(items.filter((item) => accepted.has(item.key)).map((item) => item.key));
  for (let size = -1; size !== kept.size; ) {
    size = kept.size;
    for (const item of items) if (item.requires.some((key) => !kept.has(key))) kept.delete(item.key);
  }
  return items.filter((item) => kept.has(item.key));
}

/** @typedef {"added" | "changed" | "removed"} Mark */

/**
 * Compara dois diagramas para a prévia. O que foi removido continua no desenho,
 * marcado, e só mudar de lugar não conta como alteração.
 * @param {Diagram} before @param {Diagram} after
 */
export function compare(before, after) {
  /** @type {Map<string, Mark>} */
  const marks = new Map();
  /** @template {{ id: string }} T @param {T[]} old @param {T[]} current @param {(item: T) => unknown} content @returns {T[]} */
  const merge = (old, current, content) => {
    const byId = new Map(old.map((item) => [item.id, item]));
    const ids = new Set(current.map((item) => item.id));
    for (const item of current) {
      const previous = byId.get(item.id);
      if (!previous) marks.set(item.id, "added");
      else if (previous !== item && JSON.stringify(content(previous)) !== JSON.stringify(content(item))) marks.set(item.id, "changed");
    }
    const removed = old.filter((item) => !ids.has(item.id));
    for (const { id } of removed) marks.set(id, "removed");
    return [...current, ...removed];
  };
  /** @param {Record<string, unknown>} props */
  const sorted = (props) => Object.entries(props).sort(([a], [b]) => (a < b ? -1 : 1));
  const nodes = merge(before.nodes, after.nodes, ({ kind, label, parentId, props, linkedDiagramId }) => [kind, label, parentId, sorted(props), linkedDiagramId]);
  const edges = merge(before.edges, after.edges, ({ source, target, label, props }) => [source, target, label, sorted(props)]);
  return { diagram: { ...after, nodes, edges }, marks };
}

const itemKey = z.string().max(80);
export const decisionSchema = z.discriminatedUnion("decision", [
  z.strictObject({
    decision: z.literal("accept"),
    /** Revisão que a pessoa estava vendo; não se aplica a um diagrama novo. */
    revision: z.int().min(1).optional(),
    items: z.array(itemKey).max(4000).optional(),
  }),
  z.strictObject({ decision: z.literal("reject") }),
]);

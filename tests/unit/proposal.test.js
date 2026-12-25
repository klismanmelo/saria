import { describe, expect, test } from "vitest";
import { z } from "zod";
import { absoluteRects } from "#src/domain/diagrams/geometry.js";
import { applyOperations } from "#src/domain/diagrams/operations.js";
import { FIRST, asChanges, changesProposal, compare, itemsOf, newDiagramProposal, toOperations } from "#src/domain/diagrams/proposal.js";
import { emptyDiagram, nodeSchema, operationsSchema } from "#src/domain/diagrams/schema.js";
import { orderedMessages } from "#src/domain/diagrams/sequence.js";
import { planProposal } from "#src/features/diagrams/plan.js";

/** @typedef {import("#src/domain/diagrams/schema.js").Diagram} Diagram */

const ids = (round = "") => {
  let next = 0;
  return (/** @type {string} */ prefix) => `${prefix}${round}_new${++next}`;
};
/** @param {Record<string, string>} values @returns {any[]} */
const pairs = (values) => Object.entries(values).map(([key, value]) => ({ key, value }));
/** @param {string} id @param {Record<string, unknown>} [more] @param {Record<string, string>} [props] */
const node = (id, more = {}, props = {}) => ({ id, kind: "arch.service", label: id, parent_id: "", props: pairs(props), ...more });
/** @param {string} source @param {string} target @param {Record<string, unknown>} [more] @param {Record<string, string>} [props] */
const edge = (source, target, more = {}, props = {}) => ({ source, target, label: "", props: pairs(props), after: "", ...more });
/** @param {string} id @param {Record<string, string>} values */
const change = (id, values) => ({ id, set: pairs(values) });
/** @param {Record<string, unknown>} changes @returns {any} */
const changes = (changes) => ({
  summary: "", add_nodes: [], update_nodes: [], remove_nodes: [], add_edges: [], update_edges: [], remove_edges: [], ...changes,
});

/** @param {string} id @param {number} x @param {number} y @param {string | null} [parentId] @param {string} [kind] */
const at = (id, x, y, parentId = null, kind = "arch.service") =>
  nodeSchema.parse({ id, kind, label: id, position: { x, y }, size: kind === "arch.boundary" ? { width: 300, height: 200 } : { width: 180, height: 72 }, parentId });
/** @returns {Diagram} */
const shop = () => ({
  ...emptyDiagram("architecture"),
  nodes: [at("cloud", 300, 0, null, "arch.boundary"), at("web", 0, 60), at("orders", 40, 60, "cloud")],
  edges: [{ id: "e1", source: "web", target: "orders", label: "", props: {} }],
});
/** @param {Diagram} diagram @param {Record<string, unknown>} input @param {string} [round] distingue ids de propostas seguidas */
const plan = (diagram, input, round) => {
  const operations = operationsSchema.parse(toOperations(diagram, changes(input), ids(round)));
  return { proposed: operations, ...planProposal(diagram, operations) };
};
/** @param {Diagram} diagram */
const overlaps = (diagram) => {
  const rects = absoluteRects(diagram);
  const leaves = diagram.nodes.filter(({ kind }) => kind !== "arch.boundary").map(({ id }) => rects.get(id));
  return leaves.some((a, i) => leaves.slice(i + 1).some((b) => a && b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height));
};

test("um diagrama novo sai organizado, com ids definitivos e grupos antes do conteúdo", () => {
  const input = asChanges({
    name: "Loja", type: "architecture", summary: "",
    nodes: [node("db", { kind: "arch.database", parent_id: "cloud" }, { technology: "PostgreSQL" }), node("cloud", { kind: "arch.boundary" }), node("web")],
    edges: [edge("web", "db", {}, { protocol: "HTTPS" })],
  });
  const { diagram } = plan(emptyDiagram("architecture"), input);
  expect(diagram.nodes.map(({ label }) => label)).toEqual(["cloud", "db", "web"]);
  expect(diagram.nodes[1]).toMatchObject({ parentId: diagram.nodes[0].id, props: { technology: "PostgreSQL" } });
  expect(diagram.edges[0]).toMatchObject({ source: diagram.nodes[2].id, props: { protocol: "HTTPS" } });
  expect(diagram.nodes.every(({ id }) => id.startsWith("n_new"))).toBe(true);
  expect(overlaps(diagram)).toBe(false);
});

test("itens novos entram perto dos vizinhos e o que já existia fica no lugar", () => {
  const before = shop();
  const { diagram } = plan(before, {
    add_nodes: [node("queue", { kind: "arch.queue", parent_id: "cloud" })],
    add_edges: [edge("orders", "queue")],
  });
  const [old, now] = [absoluteRects(before), absoluteRects(diagram)];
  for (const id of ["web", "orders"]) expect(now.get(id)).toEqual(old.get(id));
  const [cloud, queue] = [now.get("cloud"), now.get(diagram.nodes[3].id)];
  expect(queue && cloud && queue.x > 520 && queue.x + queue.width <= cloud.x + cloud.width).toBe(true);
  expect(overlaps(diagram)).toBe(false);
});

test("agrupar o que já existe não move nada", () => {
  const before = { ...shop(), nodes: [at("a", 0, 0), at("b", 300, 100), at("c", 900, 0), at("d", 900, 200)], edges: [] };
  const { diagram } = plan(before, {
    add_nodes: [node("g", { kind: "arch.boundary" })],
    update_nodes: [change("a", { parent_id: "g" }), change("b", { parent_id: "g" })],
  });
  const now = absoluteRects(diagram);
  expect([now.get("a"), now.get("b")]).toMatchObject([{ x: 0, y: 0 }, { x: 300, y: 100 }]);
  expect(now.get("n_new1")).toEqual({ x: -30, y: -50, width: 540, height: 250 });
});

test("remover um grupo depois de tirar um item preserva o item", () => {
  const { diagram } = plan(shop(), { update_nodes: [change("orders", { parent_id: "" })], remove_nodes: ["cloud"] });
  expect(diagram.nodes.map(({ id }) => id).sort()).toEqual(["orders", "web"]);
  expect(diagram.edges).toHaveLength(1);
});

test("o que não vem fica, vazio apaga e propriedades de outro tipo são ignoradas", () => {
  const before = shop();
  before.nodes[1] = { ...before.nodes[1], props: { technology: "React", description: "x" } };
  const { diagram } = plan(before, { update_nodes: [change("web", { technology: "", address: "10.0.0.1" })] });
  expect(diagram.nodes[1]).toMatchObject({ label: "web" });
  expect(diagram.nodes[1].props).toEqual({ description: "x" });
});

test.each([
  ["nó que não existe", { update_nodes: [change("x", { label: "y" })] }, "UNKNOWN_NODE"],
  ["conexão com nó que não existe", { add_edges: [edge("web", "x")] }, "UNKNOWN_NODE"],
  ["id repetido", { add_nodes: [node("web")] }, "DUPLICATE_ID"],
  ["elemento de outro tipo", { add_nodes: [node("x", { kind: "flow.task" })] }, "UNKNOWN_KIND"],
  ["grupo dentro dele mesmo", { add_nodes: [node("a", { parent_id: "b", kind: "arch.boundary" }), node("b", { parent_id: "a", kind: "arch.boundary" })] }, "INVALID_PARENT"],
  ["conexão que não existe", { remove_edges: ["x"] }, "UNKNOWN_EDGE"],
  ["conexão nele mesmo", { add_edges: [edge("web", "web")] }, "SELF_EDGE"],
])("recusa %s", (_, input, problem) => {
  expect(() => plan(shop(), input)).toThrow(expect.objectContaining({ code: "DIAGRAM_INVALID", details: expect.objectContaining({ problem }) }));
});

describe("aceitar em parte", () => {
  const input = {
    add_nodes: [node("queue"), node("mail")],
    add_edges: [edge("orders", "queue"), edge("queue", "mail")],
    update_nodes: [change("web", { label: "Loja" })],
  };
  test("recusar um item leva junto o que depende dele", () => {
    const { proposed } = plan(shop(), input);
    const [queue, mail, web, first, second] = itemsOf(proposed);
    expect(second.requires).toEqual([queue.key, mail.key]);
    const { items, diagram } = planProposal(shop(), proposed, new Set([mail, web, first, second].map(({ key }) => key)));
    expect(items).toEqual([mail, web]);
    expect(diagram.nodes.map(({ label }) => label)).toEqual(["cloud", "Loja", "orders", "mail"]);
  });
  test("a prévia marca o que muda e mantém o removido", () => {
    const { diagram: after } = plan(shop(), { ...input, remove_nodes: ["orders"], add_edges: [] });
    const { diagram, marks } = compare(shop(), after);
    expect(Object.fromEntries(marks)).toEqual({ n_new1: "added", n_new2: "added", web: "changed", orders: "removed", e1: "removed" });
    expect(diagram.nodes).toHaveLength(5);
  });
});

test("na sequência, mensagens entram na posição pedida", () => {
  const base = plan(emptyDiagram("sequence"), {
    add_nodes: [node("a", { kind: "seq.actor" }), node("b", { kind: "seq.participant" })],
    add_edges: [edge("a", "b", { label: "1" }), edge("b", "a", { label: "2" }, { message: "reply" })],
  }).diagram;
  const [first, second] = base.edges;
  const [a, b] = base.nodes.map(({ id }) => id);
  const { diagram } = plan(base, {
    add_nodes: [node("c", { kind: "seq.participant" })],
    add_edges: [edge(b, "c", { label: "1a", after: first.id }), edge("c", b, { label: "1b", after: first.id }), edge(a, a, { label: "0", after: FIRST })],
    update_edges: [change(second.id, { after: "" })],
  }, "2");
  expect(orderedMessages(diagram).map(({ label }) => label)).toEqual(["0", "1", "1a", "1b", "2"]);
  expect(diagram.nodes.map(({ position }) => position.x)).toEqual([0, 240, 480]);
});

test("mover um ramo do mapa mental é trocar a conexão", () => {
  const base = plan(emptyDiagram("mindmap"), {
    add_nodes: ["root", "a", "b"].map((id) => node(id, { kind: "mind.topic" })),
    add_edges: [edge("root", "a"), edge("root", "b")],
  }).diagram;
  const [root, a, b] = base.nodes;
  const move = { add_edges: [edge(a.id, b.id)], remove_edges: [base.edges[1].id] };
  const { diagram, proposed } = plan(base, move, "2");
  expect(diagram.edges.map(({ source, target }) => [source, target])).toEqual([[root.id, a.id], [a.id, b.id]]);
  // Aceitar só a conexão nova deixaria o tópico com duas origens.
  const added = itemsOf(proposed).filter((item) => item.change === "add").map((item) => item.key);
  expect(() => planProposal(base, proposed, new Set(added))).toThrow("DIAGRAM_INVALID");
});

test("aplicar e desfazer uma proposta volta ao mesmo diagrama", () => {
  const before = shop();
  const { operations } = plan(before, { add_nodes: [node("x", { parent_id: "cloud" })], remove_nodes: ["web"] });
  const { diagram, inverse } = applyOperations(before, operations);
  const { diagram: back } = applyOperations(diagram, inverse);
  expect(back.nodes.toSorted((a, b) => (a.id < b.id ? -1 : 1))).toEqual(before.nodes.toSorted((a, b) => (a.id < b.id ? -1 : 1)));
  expect(back.edges).toEqual(before.edges);
});

test("os esquemas cabem no modo estrito da API", () => {
  for (const schema of [newDiagramProposal, changesProposal]) {
    const json = JSON.stringify(z.toJSONSchema(schema));
    expect(json).not.toMatch(/"(anyOf|oneOf|minLength|maxLength|minimum|maximum|minItems|maxItems|pattern|\$ref|default)"/);
    const objects = json.match(/"type":"object"/g) ?? [];
    expect(json.match(/"additionalProperties":false/g)).toHaveLength(objects.length);
  }
});

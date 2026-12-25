import { describe, expect, test } from "vitest";
import { absoluteRects, containerAt, parallelOffsets, routeEdge } from "#src/domain/diagrams/geometry.js";
import { applyOperations } from "#src/domain/diagrams/operations.js";
import { connectionProblem } from "#src/domain/diagrams/rules.js";
import { diagramSchema, emptyDiagram, nodeSchema, operationsSchema } from "#src/domain/diagrams/schema.js";
import { messageIndexAt, moveMessage, moveParticipant, orderedMessages, orderedParticipants } from "#src/domain/diagrams/sequence.js";
import { DIAGRAM_TYPES, TYPES } from "#src/domain/diagrams/types.js";
import { organize } from "#src/features/diagrams/layout.js";

/** @typedef {import("#src/domain/diagrams/schema.js").Operation} Operation */
/** @typedef {import("#src/domain/diagrams/schema.js").Diagram} Diagram */

/** @param {string} id @param {string} [kind] @param {Record<string, unknown>} [extra] @returns {Operation} */
const node = (id, kind = "flow.task", extra = {}) => ({
  op: "node.add",
  node: nodeSchema.parse({ id, kind, label: id, position: { x: 0, y: 0 }, size: { width: 100, height: 50 }, ...extra }),
});
/** @param {string} source @param {string} target @param {Record<string, any>} [props] @returns {Operation} */
const edge = (source, target, props = {}) => ({
  op: "edge.add",
  edge: { id: `${source}-${target}`, source, target, label: "", props },
});
/** @param {import("#src/domain/diagrams/types.js").DiagramType} type @param {Operation[]} operations */
const build = (type, operations) => applyOperations(emptyDiagram(type), operations).diagram;
/** @param {Diagram} diagram */
const sorted = (diagram) => ({
  ...diagram,
  nodes: diagram.nodes.toSorted((a, b) => a.id.localeCompare(b.id)),
  edges: diagram.edges.toSorted((a, b) => a.id.localeCompare(b.id)),
});
/** @param {string} problem */
const invalid = (problem) => expect.objectContaining({ code: "DIAGRAM_INVALID", details: expect.objectContaining({ problem }) });

describe("operações", () => {
  const base = build("flowchart", [
    node("inicio", "flow.start"),
    node("grupo", "flow.group", { size: { width: 400, height: 300 } }),
    node("a", "flow.task", { parentId: "grupo", props: { description: "x" } }),
    node("b"),
    edge("inicio", "a"),
    edge("a", "b"),
  ]);

  /** @type {[string, Operation[]][]} */
  const cases = [
    ["adicionar", [node("c"), edge("b", "c")]],
    ["mudar rótulo e propriedades", [{ op: "node.update", id: "a", patch: { label: "novo", props: { description: null, technology: "Go" } } }]],
    ["mover e redimensionar", [
      { op: "node.move", id: "b", position: { x: 5, y: 6 } },
      { op: "node.resize", id: "b", size: { width: 200, height: 80 }, position: { x: 1, y: 2 } },
    ]],
    ["trocar de grupo", [{ op: "node.setParent", id: "a", parentId: null, position: { x: 9, y: 9 } }]],
    ["religar uma conexão", [{ op: "edge.update", id: "a-b", patch: { source: "b", target: "a", label: "volta" } }]],
    ["remover uma conexão", [{ op: "edge.remove", id: "a-b" }]],
    ["remover um grupo com conteúdo", [{ op: "node.remove", id: "grupo" }]],
    ["sequência longa", [{ op: "node.remove", id: "a" }, node("a"), edge("b", "a"), { op: "node.remove", id: "b" }]],
  ];
  test.each(cases)("%s e desfazer volta ao original", (_, operations) => {
    const snapshot = structuredClone(base);
    const { diagram, inverse } = applyOperations(base, operationsSchema.parse(operations));
    expect(diagram).not.toEqual(base);
    expect(diagramSchema.parse(diagram)).toEqual(diagram);
    expect(sorted(applyOperations(diagram, inverse).diagram)).toEqual(sorted(base));
    expect(base).toEqual(snapshot);
  });

  test("remover um grupo leva o conteúdo e as conexões", () => {
    const { diagram } = applyOperations(base, [{ op: "node.remove", id: "grupo" }]);
    expect(diagram.nodes.map(({ id }) => id)).toEqual(["inicio", "b"]);
    expect(diagram.edges).toEqual([]);
  });

  /** @type {[string, Operation[]][]} */
  const refused = [
    ["DUPLICATE_ID", [node("a")]],
    ["UNKNOWN_NODE", [{ op: "node.move", id: "z", position: { x: 0, y: 0 } }]],
    ["UNKNOWN_NODE", [edge("a", "z")]],
    ["UNKNOWN_EDGE", [{ op: "edge.remove", id: "z" }]],
    ["UNKNOWN_KIND", [node("c", "arch.service")]],
    ["UNKNOWN_KIND", [node("c", "constructor")]],
    ["INVALID_PARENT", [node("c", "flow.task", { parentId: "b" })]],
    ["INVALID_PARENT", [{ op: "node.setParent", id: "grupo", parentId: "grupo", position: { x: 0, y: 0 } }]],
    ["SELF_EDGE", [edge("a", "a")]],
    ["NO_INCOMING", [edge("b", "inicio")]],
    ["NO_OUTGOING", [node("fim", "flow.end"), edge("fim", "a")]],
  ];
  test.each(refused)("recusa %s sem mudar nada", (problem, operations) => {
    expect(() => applyOperations(base, operations)).toThrow(invalid(problem));
  });

  test("recusa a lista inteira se uma operação falha", () => {
    expect(() => applyOperations(base, [node("c"), edge("c", "z")])).toThrow(invalid("UNKNOWN_NODE"));
    expect(base.nodes).toHaveLength(4);
  });

  test("não herda propriedades do JavaScript ao desfazer", () => {
    const { inverse } = applyOperations(base, [{ op: "node.update", id: "a", patch: { props: { constructor: "x" } } }]);
    expect(inverse).toEqual([{ op: "node.update", id: "a", patch: { props: { constructor: null } } }]);
  });
});

test("o formato recusa campos e valores fora do contrato", () => {
  const valid = build("flowchart", [node("a")]);
  expect(diagramSchema.safeParse({ ...valid, extra: 1 }).success).toBe(false);
  expect(diagramSchema.safeParse({ ...valid, nodes: [{ ...valid.nodes[0], position: { x: Infinity, y: 0 } }] }).success).toBe(false);
  expect(diagramSchema.safeParse({ ...valid, nodes: [{ ...valid.nodes[0], props: { ["__proto__x"]: "1" } }] }).success).toBe(false);
});

describe("mapa mental", () => {
  const tree = build("mindmap", ["a", "b", "c"].map((id) => node(id, "mind.topic")).concat(edge("a", "b"), edge("b", "c")));
  test("mantém a árvore", () => {
    expect(connectionProblem(tree, { source: "c", target: "a" })).toBe("CYCLE");
    expect(connectionProblem(tree, { source: "a", target: "c" })).toBe("SINGLE_PARENT");
    expect(() => applyOperations(tree, [edge("c", "a")])).toThrow(invalid("CYCLE"));
  });
  test("religar o próprio ramo é aceito", () => {
    expect(connectionProblem(tree, { id: "b-c", source: "a", target: "c" })).toBeNull();
  });
});

describe("sequência", () => {
  const base = build("sequence", [
    ...["a", "b", "c"].map((id, i) => node(id, "seq.participant", { position: { x: i * 240, y: 0 } })),
    edge("a", "b", { order: 1 }), edge("b", "c", { order: 2 }), edge("c", "c", { order: 3 }),
  ]);
  /** @param {Diagram} diagram */
  const messages = (diagram) => orderedMessages(diagram).map(({ id }) => id);

  test("reordena mensagens alterando só a que mudou", () => {
    const operations = moveMessage(base, "c-c", 0);
    expect(operations).toHaveLength(1);
    expect(messages(applyOperations(base, operations).diagram)).toEqual(["c-c", "a-b", "b-c"]);
    expect(messages(applyOperations(base, moveMessage(base, "a-b", 2)).diagram)).toEqual(["b-c", "c-c", "a-b"]);
    expect(messages(applyOperations(base, moveMessage(base, "a-b", 1)).diagram)).toEqual(["b-c", "a-b", "c-c"]);
    expect(moveMessage(base, "a-b", 0)).toEqual([]);
  });
  test("continua certa depois de muitas trocas no mesmo ponto", () => {
    let diagram = base;
    for (let i = 0; i < 100; i++) {
      const [, , last] = messages(diagram);
      diagram = applyOperations(diagram, moveMessage(diagram, last, 1)).diagram;
      expect(messages(diagram)[1]).toBe(last);
    }
  });
  test("reordena participantes pela coluna", () => {
    const { diagram } = applyOperations(base, moveParticipant(base, "c", 10));
    expect(orderedParticipants(diagram).map(({ id }) => id)).toEqual(["c", "a", "b"]);
  });
  test("converte a altura na tela em posição", () => {
    expect([messageIndexAt(base, -50), messageIndexAt(base, 102), messageIndexAt(base, 165)]).toEqual([0, 0, 1]);
  });
});

describe("geometria", () => {
  const nested = build("architecture", [
    node("fora", "arch.boundary", { position: { x: 100, y: 100 }, size: { width: 500, height: 400 } }),
    node("dentro", "arch.boundary", { parentId: "fora", position: { x: 50, y: 50 }, size: { width: 200, height: 200 } }),
    node("s", "arch.service", { parentId: "dentro", position: { x: 10, y: 20 } }),
  ]);
  test("soma a posição dos grupos", () => {
    expect(absoluteRects(nested).get("s")).toMatchObject({ x: 160, y: 170 });
  });
  test("encontra o grupo mais interno", () => {
    expect(containerAt(nested, { x: 200, y: 200 })).toBe("dentro");
    expect(containerAt(nested, { x: 200, y: 200 }, new Set(["dentro"]))).toBe("fora");
    expect(containerAt(nested, { x: 0, y: 0 })).toBeNull();
  });
  test("a rota sai e chega nas bordas dos nós", () => {
    const from = { x: 0, y: 0, width: 100, height: 50 };
    expect(routeEdge(from, { x: 0, y: 200, width: 100, height: 50 }).path).toBe("M50 50L50 200");
    expect(routeEdge(from, { x: 300, y: 0, width: 100, height: 50 }).path).toBe("M100 25L300 25");
    expect(routeEdge(from, from).path).not.toContain("NaN");
  });
  test("separa conexões paralelas", () => {
    const diagram = build("flowchart", [node("a"), node("b"), edge("a", "b"), edge("b", "a")]);
    expect([...parallelOffsets(diagram).values()]).toEqual([-12, 12]);
  });
});

describe("organização automática", () => {
  /** @param {Diagram} diagram */
  const overlaps = (diagram) => {
    const rects = absoluteRects(diagram);
    return diagram.nodes.some((a, i) => diagram.nodes.slice(i + 1).some((b) => {
      if (a.parentId !== b.parentId) return false;
      const [r, s] = [rects.get(a.id), rects.get(b.id)];
      return r && s && r.x < s.x + s.width && s.x < r.x + r.width && r.y < s.y + s.height && s.y < r.y + r.height;
    }));
  };
  test.each(DIAGRAM_TYPES.filter((type) => !TYPES[type].ordered))("%s fica sem sobreposição", (type) => {
    const ids = Array.from({ length: 40 }, (_, i) => `n${i}`);
    const messy = build(type, [
      ...ids.map((id) => node(id, TYPES[type].defaultKind)),
      ...ids.slice(1).map((id, i) => edge(`n${Math.floor(i / 3)}`, id)),
    ]);
    expect(overlaps(messy)).toBe(true);
    const tidy = applyOperations(messy, organize(messy)).diagram;
    expect(overlaps(tidy)).toBe(false);
    expect(organize(tidy)).toEqual([]);
  });
  test("ajusta o grupo ao conteúdo, com conexões que o atravessam", () => {
    const messy = build("architecture", [
      node("g", "arch.boundary"),
      node("a", "arch.service", { parentId: "g" }), node("b", "arch.service", { parentId: "g" }), node("c", "arch.service"),
      edge("a", "b"), edge("b", "c"), edge("c", "g"), edge("g", "a"),
    ]);
    const tidy = applyOperations(messy, organize(messy)).diagram;
    expect(overlaps(tidy)).toBe(false);
    const rects = absoluteRects(tidy);
    const [g, b] = [rects.get("g"), rects.get("b")];
    expect(g && b && b.x + b.width < g.x + g.width && b.y + b.height < g.y + g.height).toBe(true);
  });
});

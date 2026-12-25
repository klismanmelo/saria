import { absoluteRects, boundsOf, centerOf, containerAt, snap } from "#src/domain/diagrams/geometry.js";
import { applyOperations } from "#src/domain/diagrams/operations.js";
import { COLUMN, moveParticipant, nextOrder, orderedParticipants } from "#src/domain/diagrams/sequence.js";
import { TYPES, containerKind, kindOf } from "#src/domain/diagrams/types.js";
import { organize } from "#src/features/diagrams/layout.js";

/**
 * Comandos do editor como listas de operações. Nenhum altera estado: quem chama
 * confirma pela store, com desfazer e salvamento.
 */

/** @typedef {import("#src/domain/diagrams/schema.js").Diagram} Diagram */
/** @typedef {import("#src/domain/diagrams/schema.js").DiagramNode} DiagramNode */
/** @typedef {import("#src/domain/diagrams/schema.js").DiagramEdge} DiagramEdge */
/** @typedef {import("#src/domain/diagrams/schema.js").Operation} Operation */
/** @typedef {import("#src/domain/diagrams/schema.js").Point} Point */
/** @typedef {{ operations: Operation[], nodes: string[] }} Created */

/** @param {string} prefix */
const newId = (prefix) => `${prefix}_${crypto.randomUUID().slice(0, 13)}`;

/** @param {Diagram} diagram @param {string} source @param {string} target @returns {DiagramEdge} */
const newEdge = (diagram, source, target) => ({
  id: newId("e"),
  source,
  target,
  label: "",
  props: TYPES[diagram.type].ordered ? { order: nextOrder(diagram), message: "sync" } : {},
});

/** @param {Diagram} diagram @param {string} source @param {string} target @returns {{ operation: Operation, id: string }} */
export function connect(diagram, source, target) {
  const edge = newEdge(diagram, source, target);
  return { operation: { op: "edge.add", edge }, id: edge.id };
}

/**
 * Cria um nó centrado em `center`, dentro do grupo que estiver ali, e o conecta
 * a partir de `connectFrom` quando pedido.
 * @param {Diagram} diagram
 * @param {{ kind: string, center: Point, connectFrom?: string, avoid?: boolean }} options `avoid` procura um lugar livre
 * @returns {Created}
 */
export function addNode(diagram, { kind, center, connectFrom, avoid = false }) {
  const definition = kindOf(diagram.type, kind);
  if (!definition) return { operations: [], nodes: [] };
  const { size } = definition;
  const id = newId("n");
  const node = { id, kind, label: "", size, parentId: null, props: {}, linkedDiagramId: null };
  /** @type {Operation[]} */
  const connection = connectFrom ? [connect(diagram, connectFrom, id).operation] : [];

  if (TYPES[diagram.type].ordered) {
    const count = diagram.nodes.length;
    const right = Math.max(-COLUMN, ...diagram.nodes.map((other) => other.position.x)) + COLUMN;
    /** @type {Operation} */
    const add = { op: "node.add", node: { ...node, position: { x: right, y: 0 } } };
    const reorder = avoid ? [] : moveParticipant(applyOperations(diagram, [add]).diagram, id, center.x - COLUMN / 2);
    return { operations: count === 0 ? [add] : [add, ...reorder, ...connection], nodes: [id] };
  }

  const rects = absoluteRects(diagram);
  let point = center;
  for (let i = 0; avoid && i < 40 && taken(diagram, rects, point); i++) point = { x: point.x + 30, y: point.y + 30 };
  const parentId = definition.container ? null : containerAt(diagram, point);
  const origin = (parentId && rects.get(parentId)) || { x: 0, y: 0 };
  const position = { x: snap(point.x - size.width / 2 - origin.x), y: snap(point.y - size.height / 2 - origin.y) };
  return { operations: [{ op: "node.add", node: { ...node, parentId, position } }, ...connection], nodes: [id] };
}

/** Já existe um nó centrado ali? @param {Diagram} diagram @param {ReturnType<typeof absoluteRects>} rects @param {Point} point */
const taken = (diagram, rects, point) =>
  diagram.nodes.some((node) => {
    const rect = rects.get(node.id);
    if (!rect) return false;
    const { x, y } = centerOf(rect);
    return Math.abs(x - point.x) < 20 && Math.abs(y - point.y) < 20;
  });

/** Tira da lista o que está dentro de outro item da lista. @param {Diagram} diagram @param {string[]} ids */
export function outermost(diagram, ids) {
  const chosen = new Set(ids);
  const byId = new Map(diagram.nodes.map((node) => [node.id, node]));
  return ids.filter((id) => {
    let parentId = byId.get(id)?.parentId;
    while (parentId) {
      if (chosen.has(parentId)) return false;
      parentId = byId.get(parentId)?.parentId;
    }
    return byId.has(id);
  });
}

/** @param {Diagram} diagram @param {{ nodes: string[], edges: string[] }} selection @returns {Operation[]} */
export function removeSelection(diagram, selection) {
  /** @type {Operation[]} */
  const edges = selection.edges.map((id) => ({ op: "edge.remove", id }));
  /** @type {Operation[]} */
  const nodes = outermost(diagram, selection.nodes).map((id) => ({ op: "node.remove", id }));
  return [...edges, ...nodes];
}

/** Nós com tudo o que contêm e as conexões entre eles. @param {Diagram} diagram @param {string[]} ids */
export function extract(diagram, ids) {
  const chosen = new Set(ids);
  for (let size = -1; size !== chosen.size; ) {
    size = chosen.size;
    for (const node of diagram.nodes) if (node.parentId && chosen.has(node.parentId)) chosen.add(node.id);
  }
  const rects = absoluteRects(diagram);
  return {
    type: diagram.type,
    nodes: diagram.nodes
      .filter((node) => chosen.has(node.id))
      .map((node) => {
        if (node.parentId && chosen.has(node.parentId)) return node;
        const { x, y } = rects.get(node.id) ?? node.position;
        return { ...node, parentId: null, position: { x, y } };
      }),
    edges: diagram.edges.filter((edge) => chosen.has(edge.source) && chosen.has(edge.target)),
  };
}

/** @typedef {ReturnType<typeof extract>} Fragment */

/** Insere um trecho com novos ids. @param {Diagram} diagram @param {Fragment} fragment @returns {Created} */
export function insert(diagram, fragment) {
  const ids = new Map(fragment.nodes.map((node) => [node.id, newId("n")]));
  /** @param {string} id */
  const renamed = (id) => ids.get(id) ?? id;
  const { ordered } = TYPES[diagram.type];
  const shift = ordered ? COLUMN * 1000 : 40;
  const order = nextOrder(diagram);
  /** @type {Operation[]} */
  const nodes = fragment.nodes.map((node) => ({
    op: "node.add",
    node: {
      ...node,
      id: renamed(node.id),
      parentId: node.parentId && renamed(node.parentId),
      position: node.parentId ? node.position : { x: node.position.x + shift, y: node.position.y + (ordered ? 0 : shift) },
    },
  }));
  /** @type {Operation[]} */
  const edges = fragment.edges.map((edge, i) => ({
    op: "edge.add",
    edge: {
      ...edge,
      id: newId("e"),
      source: renamed(edge.source),
      target: renamed(edge.target),
      props: ordered ? { ...edge.props, order: order + i } : edge.props,
    },
  }));
  const roots = fragment.nodes.filter((node) => !node.parentId).map((node) => renamed(node.id));
  const operations = [...nodes, ...edges];
  if (ordered && roots.length) operations.push(...alignColumns(applyOperations(diagram, operations).diagram));
  return { operations, nodes: roots };
}

/** @param {Diagram} diagram @returns {Operation[]} */
const alignColumns = (diagram) =>
  orderedParticipants(diagram)
    .map((node, i) => ({ node, x: i * COLUMN }))
    .filter(({ node, x }) => node.position.x !== x)
    .map(({ node, x }) => ({ op: "node.move", id: node.id, position: { x, y: 0 } }));

/** Envolve a seleção em um grupo novo. @param {Diagram} diagram @param {string[]} ids @returns {Created} */
export function group(diagram, ids) {
  const kind = containerKind(diagram.type);
  const members = outermost(diagram, ids);
  const nodes = diagram.nodes.filter((node) => members.includes(node.id));
  const parentId = nodes[0]?.parentId ?? null;
  // Só agrupa itens do mesmo nível, para não tirar nada de outro grupo sem querer.
  if (!kind || nodes.length === 0 || nodes.some((node) => node.parentId !== parentId)) return { operations: [], nodes: [] };
  const bounds = boundsOf(nodes.map((node) => ({ ...node.position, ...node.size })));
  if (!bounds) return { operations: [], nodes: [] };
  const id = newId("n");
  const position = { x: snap(bounds.x - 30), y: snap(bounds.y - 50) };
  const size = { width: snap(bounds.width + 60), height: snap(bounds.height + 80) };
  return {
    nodes: [id],
    operations: [
      { op: "node.add", node: { id, kind, label: "", position, size, parentId, props: {}, linkedDiagramId: null } },
      ...nodes.map((node) => /** @type {Operation} */ ({
        op: "node.setParent",
        id: node.id,
        parentId: id,
        position: { x: node.position.x - position.x, y: node.position.y - position.y },
      })),
    ],
  };
}

/** Desfaz os grupos escolhidos e solta o conteúdo no nível de cima. @param {Diagram} diagram @param {string[]} ids @returns {Created} */
export function ungroup(diagram, ids) {
  const groups = outermost(diagram, ids)
    .map((id) => diagram.nodes.find((node) => node.id === id))
    .filter((node) => node !== undefined && kindOf(diagram.type, node.kind)?.container);
  /** @type {Operation[]} */
  const operations = [];
  /** @type {string[]} */
  const released = [];
  for (const container of groups) {
    if (!container) continue;
    for (const child of diagram.nodes.filter((node) => node.parentId === container.id)) {
      released.push(child.id);
      const position = { x: child.position.x + container.position.x, y: child.position.y + container.position.y };
      operations.push({ op: "node.setParent", id: child.id, parentId: container.parentId, position });
    }
    operations.push({ op: "node.remove", id: container.id });
  }
  return { operations, nodes: released };
}

/**
 * Termina um arraste: posiciona os nós e os põe no grupo em que foram soltos.
 * @param {Diagram} diagram @param {Map<string, Point>} positions posição de cada nó, relativa ao grupo atual
 * @returns {Operation[]}
 */
export function drop(diagram, positions) {
  const ids = outermost(diagram, [...positions.keys()]);
  if (TYPES[diagram.type].ordered) {
    const [id] = ids;
    const node = diagram.nodes.find((other) => other.id === id);
    const position = positions.get(id);
    return node && position ? moveParticipant(diagram, id, position.x + (node.size.width - COLUMN) / 2) : [];
  }
  const rects = absoluteRects(diagram);
  const ignored = new Set(extract(diagram, ids).nodes.map((node) => node.id));
  return ids.flatMap(/** @returns {Operation[]} */ (id) => {
    const node = diagram.nodes.find((other) => other.id === id);
    const position = positions.get(id);
    if (!node || !position) return [];
    const from = (node.parentId && rects.get(node.parentId)) || { x: 0, y: 0 };
    const absolute = { x: from.x + position.x, y: from.y + position.y };
    const parentId = containerAt(diagram, centerOf({ ...absolute, ...node.size }), ignored);
    if (parentId !== node.parentId) {
      const to = (parentId && rects.get(parentId)) || { x: 0, y: 0 };
      return [{ op: "node.setParent", id, parentId, position: { x: absolute.x - to.x, y: absolute.y - to.y } }];
    }
    const still = position.x === node.position.x && position.y === node.position.y;
    return still ? [] : [{ op: "node.move", id, position }];
  });
}

/** Ramo novo no mapa mental, já no lugar. @param {Diagram} diagram @param {string} parent @returns {Created} */
export function addBranch(diagram, parent) {
  const { operations, nodes } = addNode(diagram, {
    kind: TYPES[diagram.type].defaultKind,
    center: { x: 0, y: 0 },
    connectFrom: parent,
  });
  return { operations: [...operations, ...organize(applyOperations(diagram, operations).diagram)], nodes };
}

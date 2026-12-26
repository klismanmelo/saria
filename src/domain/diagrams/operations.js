import { assertValidDiagram, reject } from "./rules.js";

/** @typedef {import("./schema.js").Diagram} Diagram */
/** @typedef {import("./schema.js").DiagramNode} DiagramNode */
/** @typedef {import("./schema.js").DiagramEdge} DiagramEdge */
/** @typedef {import("./schema.js").Operation} Operation */
/** @typedef {{ nodes: Map<string, DiagramNode>, edges: Map<string, DiagramEdge> }} Draft */

/**
 * Aplica uma lista de operações e devolve o novo diagrama com as operações que
 * o desfazem. Ou a lista inteira vale, ou nada muda: qualquer problema lança
 * `DIAGRAM_INVALID`. O que não mudou mantém a mesma referência.
 * @param {Diagram} diagram
 * @param {Operation[]} operations
 * @returns {{ diagram: Diagram, inverse: Operation[] }}
 */
export function applyOperations(diagram, operations) {
  /** @type {Draft} */
  const draft = {
    nodes: new Map(diagram.nodes.map((node) => [node.id, node])),
    edges: new Map(diagram.edges.map((edge) => [edge.id, edge])),
  };
  /** @type {Operation[][]} */
  const inverses = operations.map((operation) => apply(draft, operation));
  const next = { ...diagram, nodes: [...draft.nodes.values()], edges: [...draft.edges.values()] };
  assertValidDiagram(next);
  return { diagram: next, inverse: inverses.reverse().flat() };
}

/** Altera o rascunho e devolve o inverso. @param {Draft} draft @param {Operation} operation @returns {Operation[]} */
function apply(draft, operation) {
  switch (operation.op) {
    case "node.add": {
      const { node } = operation;
      if (draft.nodes.has(node.id)) reject("DUPLICATE_ID", node.id);
      draft.nodes.set(node.id, node);
      return [{ op: "node.remove", id: node.id }];
    }
    case "node.update": {
      const node = nodeIn(draft, operation.id);
      const { next, previous } = patched(node, operation.patch);
      draft.nodes.set(node.id, next);
      return [{ op: "node.update", id: node.id, patch: previous }];
    }
    case "node.move": {
      const node = nodeIn(draft, operation.id);
      draft.nodes.set(node.id, { ...node, position: operation.position });
      return [{ op: "node.move", id: node.id, position: node.position }];
    }
    case "node.resize": {
      const node = nodeIn(draft, operation.id);
      draft.nodes.set(node.id, { ...node, size: operation.size, position: operation.position });
      return [{ op: "node.resize", id: node.id, size: node.size, position: node.position }];
    }
    case "node.setParent": {
      const node = nodeIn(draft, operation.id);
      draft.nodes.set(node.id, { ...node, parentId: operation.parentId, position: operation.position });
      return [{ op: "node.setParent", id: node.id, parentId: node.parentId, position: node.position }];
    }
    case "node.remove": {
      const removed = withDescendants(draft, nodeIn(draft, operation.id));
      const ids = new Set(removed.map((node) => node.id));
      const edges = [...draft.edges.values()].filter((edge) => ids.has(edge.source) || ids.has(edge.target));
      for (const edge of edges) draft.edges.delete(edge.id);
      for (const id of ids) draft.nodes.delete(id);
      return [
        ...removed.map((node) => /** @type {Operation} */ ({ op: "node.add", node })),
        ...edges.map((edge) => /** @type {Operation} */ ({ op: "edge.add", edge })),
      ];
    }
    case "edge.add": {
      const { edge } = operation;
      if (draft.edges.has(edge.id)) reject("DUPLICATE_ID", edge.id);
      draft.edges.set(edge.id, edge);
      return [{ op: "edge.remove", id: edge.id }];
    }
    case "edge.update": {
      const edge = edgeIn(draft, operation.id);
      const { next, previous } = patched(edge, operation.patch);
      draft.edges.set(edge.id, next);
      return [{ op: "edge.update", id: edge.id, patch: previous }];
    }
    case "edge.remove": {
      const edge = edgeIn(draft, operation.id);
      draft.edges.delete(edge.id);
      return [{ op: "edge.add", edge }];
    }
  }
}

/** @param {Draft} draft @param {string} id */
const nodeIn = (draft, id) => draft.nodes.get(id) ?? reject("UNKNOWN_NODE", id);
/** @param {Draft} draft @param {string} id */
const edgeIn = (draft, id) => draft.edges.get(id) ?? reject("UNKNOWN_EDGE", id);

/** O nó e tudo o que está dentro dele, pais antes dos filhos. @param {Draft} draft @param {DiagramNode} node */
function withDescendants(draft, node) {
  const found = [node];
  for (const parent of found) {
    for (const child of draft.nodes.values()) if (child.parentId === parent.id) found.push(child);
  }
  return found;
}

/**
 * Aplica uma alteração parcial e calcula a que volta ao valor anterior.
 * @template {{ props: Record<string, string | number | boolean> }} T
 * @param {T} item
 * @param {any} patch
 * @returns {{ next: T, previous: any }}
 */
function patched(item, patch) {
  const { props, ...fields } = patch;
  /** @type {any} */
  const current = item;
  /** @type {any} */
  const previous = {};
  /** @type {any} */
  const next = { ...item };
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    // Um campo criado depois do diagrama ainda não existe nele.
    previous[key] = current[key] ?? null;
    next[key] = value;
  }
  if (props) {
    next.props = { ...item.props };
    previous.props = {};
    for (const [key, value] of Object.entries(props)) {
      previous.props[key] = Object.hasOwn(item.props, key) ? item.props[key] : null;
      if (value === null) delete next.props[key];
      else next.props[key] = value;
    }
  }
  return { next, previous };
}

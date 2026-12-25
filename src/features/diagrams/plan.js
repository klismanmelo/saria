import { organize } from "./layout.js";
import { absoluteRects, boundsOf, centerOf, depths, snap } from "#src/domain/diagrams/geometry.js";
import { applyOperations } from "#src/domain/diagrams/operations.js";
import { acceptedItems } from "#src/domain/diagrams/proposal.js";
import { COLUMN, orderedParticipants } from "#src/domain/diagrams/sequence.js";
import { TYPES, kindOf } from "#src/domain/diagrams/types.js";

/** @typedef {import("#src/domain/diagrams/schema.js").Diagram} Diagram */
/** @typedef {import("#src/domain/diagrams/schema.js").DiagramNode} DiagramNode */
/** @typedef {import("#src/domain/diagrams/schema.js").Operation} Operation */
/** @typedef {import("#src/domain/diagrams/schema.js").Rect} Rect */

const PADDING = { side: 30, top: 50 };
const GAP = 70;
const MARGIN = 20;

/**
 * Transforma os itens aceitos em operações prontas para gravar, com o lugar de
 * cada elemento. O navegador usa para a prévia e o servidor, para aplicar: os
 * dois chegam ao mesmo resultado. Lança `DIAGRAM_INVALID` se não for possível.
 * @param {Diagram} diagram @param {Operation[]} operations @param {ReadonlySet<string>} [accepted]
 */
export function planProposal(diagram, operations, accepted) {
  const items = acceptedItems(operations, accepted);
  const structure = items.flatMap((item) => item.operations);
  const { diagram: draft } = applyOperations(diagram, structure);
  const layout = placeNew(diagram, draft);
  const { diagram: result } = applyOperations(draft, layout);
  return { items, operations: [...structure, ...layout], diagram: result };
}

/** @param {Diagram} before @param {Diagram} draft @returns {Operation[]} */
function placeNew(before, draft) {
  const known = new Map(before.nodes.map((node) => [node.id, node]));
  const fresh = draft.nodes.filter((node) => known.get(node.id)?.parentId !== node.parentId);
  if (TYPES[draft.type].ordered) {
    const added = new Set(fresh.map((node) => node.id));
    const kept = orderedParticipants(draft).filter((node) => !added.has(node.id));
    return [...kept, ...fresh].flatMap((node, i) => moveTo(node, { x: i * COLUMN, y: 0 }));
  }
  const connections = (/** @type {Diagram} */ { edges }) => edges.map(({ source, target }) => `${source} ${target}`).sort().join();
  // No mapa mental a posição vem sempre da árvore.
  if (TYPES[draft.type].tree) return connections(before) === connections(draft) && !fresh.length ? [] : organize(draft);
  if (fresh.length === 0) return [];
  if (fresh.filter((node) => !known.has(node.id)).length >= draft.nodes.length / 2) return organize(draft);
  return fitIn(before, draft, fresh);
}

/** @param {DiagramNode} node @param {{ x: number, y: number }} position @returns {Operation[]} */
const moveTo = (node, position) =>
  position.x === node.position.x && position.y === node.position.y ? [] : [{ op: "node.move", id: node.id, position }];

/**
 * Encaixa os elementos novos perto do que se conecta a eles, sem mexer no que a
 * pessoa já posicionou. Só os grupos crescem.
 * @param {Diagram} before @param {Diagram} draft @param {DiagramNode[]} fresh
 */
function fitIn(before, draft, fresh) {
  const old = absoluteRects(before);
  const isGroup = (/** @type {DiagramNode} */ node) => Boolean(kindOf(draft.type, node.kind)?.container);
  const childrenOf = (/** @type {string} */ id) => draft.nodes.filter((node) => node.parentId === id);
  const down = draft.type === "flowchart";
  /** @type {Map<string, Rect>} */
  const placed = new Map();
  const added = new Set(fresh.map((node) => node.id));
  const carried = new Set(added);
  const kept = new Set(draft.nodes.map((node) => node.id));
  const formerParent = new Map(before.nodes.map((node) => [node.id, node.parentId]));
  for (const node of draft.nodes) {
    const rect = old.get(node.id);
    if (!rect) continue;
    // Agrupar ou desagrupar o que já existe não tira ninguém do lugar.
    const regrouped = node.parentId === null ? !kept.has(formerParent.get(node.id) ?? "") : !old.has(node.parentId);
    if (added.has(node.id) && !regrouped) continue;
    placed.set(node.id, rect);
    carried.delete(node.id);
  }
  const byId = new Map(draft.nodes.map((node) => [node.id, node]));
  const isLeaf = (/** @type {DiagramNode} */ node) => !isGroup(node) || childrenOf(node.id).length === 0;
  const waiting = draft.nodes.filter((node) => carried.has(node.id) && isLeaf(node));
  const inside = (/** @type {DiagramNode} */ node, /** @type {string} */ ancestor) => {
    for (let id = node.parentId; id; id = byId.get(id)?.parentId ?? null) if (id === ancestor) return true;
    return false;
  };

  /** Vizinho já posicionado e o lado em que o novo deve ficar. @param {DiagramNode} node */
  const anchorOf = (node) => {
    for (const edge of draft.edges) {
      const source = edge.target === node.id ? placed.get(edge.source) : undefined;
      if (source) return { rect: source, side: 1 };
      const target = edge.source === node.id ? placed.get(edge.target) : undefined;
      if (target) return { rect: target, side: -1 };
    }
  };
  /** @param {DiagramNode} node @param {Rect} rect */
  const blocked = (node, rect) =>
    [...placed].some(([id, other]) => {
      const owner = byId.get(id);
      if (!owner || (isGroup(owner) && inside(node, id))) return false;
      return (
        rect.x < other.x + other.width + MARGIN && rect.x + rect.width + MARGIN > other.x &&
        rect.y < other.y + other.height + MARGIN && rect.y + rect.height + MARGIN > other.y
      );
    });

  while (waiting.length) {
    const index = Math.max(0, waiting.findIndex((node) => anchorOf(node)));
    const [node] = waiting.splice(index, 1);
    const { width, height } = node.size;
    const anchor = anchorOf(node);
    const parentRect = node.parentId ? placed.get(node.parentId) : undefined;
    const around = parentRect ?? boundsOf([...placed.values()]);
    /** @type {Rect} */
    let start = { x: 0, y: 0, width, height };
    if (anchor) {
      const { rect, side } = anchor;
      const middle = centerOf(rect);
      start = down
        ? { ...start, x: middle.x - width / 2, y: side === 1 ? rect.y + rect.height + GAP : rect.y - GAP - height }
        : { ...start, x: side === 1 ? rect.x + rect.width + GAP : rect.x - GAP - width, y: middle.y - height / 2 };
    } else if (around) {
      start = parentRect
        ? { ...start, x: around.x + PADDING.side, y: around.y + PADDING.top }
        : { ...start, x: around.x, y: around.y + around.height + GAP };
    }
    // Dentro de um grupo que já existe, o item não sai pela esquerda nem por cima.
    if (parentRect) start = { ...start, x: Math.max(start.x, parentRect.x + PADDING.side), y: Math.max(start.y, parentRect.y + PADDING.top) };
    const step = (down ? width : height) + MARGIN;
    let spot = start;
    for (let i = 1; i < 80 && blocked(node, spot); i++) {
      const shift = parentRect ? (i * step) / 2 : (Math.ceil(i / 2) * (i % 2 ? 1 : -1) * step) / 2;
      spot = down ? { ...start, x: start.x + shift } : { ...start, y: start.y + shift };
    }
    placed.set(node.id, { ...spot, x: snap(spot.x), y: snap(spot.y) });
  }

  // De dentro para fora, cada grupo cresce até conter o que recebeu.
  const depth = depths(draft);
  const groups = draft.nodes.filter((node) => isGroup(node) && !isLeaf(node));
  for (const group of groups.sort((a, b) => (depth.get(b.id) ?? 0) - (depth.get(a.id) ?? 0))) {
    const content = boundsOf(childrenOf(group.id).flatMap((node) => placed.get(node.id) ?? []));
    if (!content) continue;
    const needed = {
      x: snap(content.x - PADDING.side),
      y: snap(content.y - PADDING.top),
      width: snap(content.width + PADDING.side * 2),
      height: snap(content.height + PADDING.top + PADDING.side),
    };
    const current = placed.get(group.id);
    placed.set(group.id, (current && boundsOf([current, needed])) ?? needed);
  }

  /** @type {Operation[]} */
  const operations = [];
  for (const node of draft.nodes) {
    const rect = placed.get(node.id);
    if (!rect) continue;
    const origin = (node.parentId && placed.get(node.parentId)) || { x: 0, y: 0 };
    const position = { x: rect.x - origin.x, y: rect.y - origin.y };
    if (rect.width !== node.size.width || rect.height !== node.size.height) {
      operations.push({ op: "node.resize", id: node.id, size: { width: rect.width, height: rect.height }, position });
    } else operations.push(...moveTo(node, position));
  }
  return operations;
}

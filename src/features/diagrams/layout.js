import dagre from "@dagrejs/dagre";
import { GRID, snap } from "#src/domain/diagrams/geometry.js";
import { TYPES, kindOf } from "#src/domain/diagrams/types.js";

/** @typedef {import("#src/domain/diagrams/schema.js").Diagram} Diagram */
/** @typedef {import("#src/domain/diagrams/schema.js").DiagramNode} DiagramNode */
/** @typedef {import("#src/domain/diagrams/schema.js").Operation} Operation */
/** @typedef {import("#src/domain/diagrams/schema.js").Point} Point */
/** @typedef {import("#src/domain/diagrams/schema.js").Size} Size */

const PADDING = { side: 30, top: 50 };

/** Operações que organizam o diagrama. Só inclui o que muda. @param {Diagram} diagram @returns {Operation[]} */
export function organize(diagram) {
  const type = TYPES[diagram.type];
  if (type.ordered) return [];
  const { positions, sizes } = type.tree ? { positions: treePositions(diagram), sizes: new Map() } : layered(diagram);
  /** @type {Operation[]} */
  const operations = [];
  for (const node of diagram.nodes) {
    const position = positions.get(node.id) ?? node.position;
    const size = sizes.get(node.id) ?? node.size;
    if (size.width !== node.size.width || size.height !== node.size.height) {
      operations.push({ op: "node.resize", id: node.id, size, position });
    } else if (position.x !== node.position.x || position.y !== node.position.y) {
      operations.push({ op: "node.move", id: node.id, position });
    }
  }
  return operations;
}

/**
 * Organiza em camadas, de dentro para fora: cada grupo é resolvido sozinho e
 * depois entra no nível de cima como um nó comum.
 * @param {Diagram} diagram
 */
function layered(diagram) {
  /** @type {Map<string, Point>} */
  const positions = new Map();
  /** @type {Map<string, Size>} */
  const sizes = new Map();
  const byId = new Map(diagram.nodes.map((node) => [node.id, node]));
  const rankdir = diagram.type === "flowchart" ? "TB" : "LR";

  /** Ancestral do nó que está diretamente em `level`. @param {string} id @param {string | null} level */
  const lift = (id, level) => {
    let node = byId.get(id);
    while (node && node.parentId !== level) node = node.parentId === null ? undefined : byId.get(node.parentId);
    return node?.id;
  };

  /** @param {string | null} level @returns {Size} */
  const arrange = (level) => {
    const children = diagram.nodes.filter((node) => node.parentId === level);
    const graph = new dagre.graphlib.Graph({ multigraph: true });
    graph.setGraph({ rankdir, nodesep: diagram.type === "flowchart" ? 90 : 50, ranksep: 70, edgesep: 20 });
    graph.setDefaultEdgeLabel(() => ({}));
    for (const node of children) {
      const hasChildren = diagram.nodes.some((other) => other.parentId === node.id);
      if (kindOf(diagram.type, node.kind)?.container && hasChildren) sizes.set(node.id, arrange(node.id));
      graph.setNode(node.id, { ...(sizes.get(node.id) ?? node.size) });
    }
    for (const edge of diagram.edges) {
      const source = lift(edge.source, level);
      const target = lift(edge.target, level);
      if (source && target && source !== target) graph.setEdge(source, target, {}, edge.id);
    }
    dagre.layout(graph);
    const origin = level === null ? { x: 0, y: 0 } : { x: PADDING.side, y: PADDING.top };
    let [width, height] = [0, 0];
    for (const child of children) {
      const placed = graph.node(child.id);
      const size = sizes.get(child.id) ?? child.size;
      const position = { x: snap(origin.x + placed.x - size.width / 2), y: snap(origin.y + placed.y - size.height / 2) };
      positions.set(child.id, position);
      width = Math.max(width, position.x + size.width);
      height = Math.max(height, position.y + size.height);
    }
    return { width: snap(width + PADDING.side + GRID / 2), height: snap(height + PADDING.side + GRID / 2) };
  };
  arrange(null);
  return { positions, sizes };
}

/**
 * Mapa mental: a raiz no centro e os ramos divididos entre os dois lados.
 * @param {Diagram} diagram @returns {Map<string, Point>}
 */
function treePositions(diagram) {
  const gap = { x: 70, y: 18 };
  const byId = new Map(diagram.nodes.map((node) => [node.id, node]));
  const targets = new Set(diagram.edges.map((edge) => edge.target));
  /** @type {Map<string, DiagramNode[]>} */
  const children = new Map(diagram.nodes.map((node) => [node.id, []]));
  for (const edge of diagram.edges) {
    const child = byId.get(edge.target);
    if (child) children.get(edge.source)?.push(child);
  }
  /** @param {DiagramNode} node */
  const childrenOf = (node) => children.get(node.id) ?? [];
  /** @type {Map<string, number>} */
  const heights = new Map();
  /** @param {DiagramNode[]} nodes @returns {number} */
  const stack = (nodes) => nodes.reduce((sum, node) => sum + heightOf(node), 0) + Math.max(0, nodes.length - 1) * gap.y;
  /** @param {DiagramNode} node @returns {number} */
  const heightOf = (node) => {
    const value = heights.get(node.id) ?? Math.max(node.size.height, stack(childrenOf(node)));
    heights.set(node.id, value);
    return value;
  };
  /** @type {Map<string, Point>} */
  const positions = new Map();
  /** @param {DiagramNode[]} nodes @param {number} edge borda do pai @param {number} center @param {1 | -1} side */
  const place = (nodes, edge, center, side) => {
    let top = center - stack(nodes) / 2;
    for (const node of nodes) {
      const height = heightOf(node);
      const x = side === 1 ? edge + gap.x : edge - gap.x - node.size.width;
      const middle = top + height / 2;
      positions.set(node.id, { x: snap(x), y: snap(middle - node.size.height / 2) });
      place(childrenOf(node), side === 1 ? x + node.size.width : x, middle, side);
      top += height + gap.y;
    }
  };
  let top = 0;
  for (const root of diagram.nodes.filter((node) => !targets.has(node.id))) {
    const branches = childrenOf(root);
    const half = branches.length < 4 ? branches.length : Math.ceil(branches.length / 2);
    const [right, left] = [branches.slice(0, half), branches.slice(half)];
    const height = Math.max(root.size.height, stack(right), stack(left));
    const center = top + height / 2;
    positions.set(root.id, { x: 0, y: snap(center - root.size.height / 2) });
    place(right, root.size.width, center, 1);
    place(left, 0, center, -1);
    top += height + 60;
  }
  return positions;
}

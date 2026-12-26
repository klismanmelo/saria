import { DomainError } from "../errors.js";
import { MAX_EDGES, MAX_NODES } from "./schema.js";
import { TYPES, kindOf } from "./types.js";

/** @typedef {import("./schema.js").Diagram} Diagram */
/** @typedef {import("./schema.js").DiagramEdge} DiagramEdge */

/**
 * @typedef {"DUPLICATE_ID" | "UNKNOWN_NODE" | "UNKNOWN_EDGE" | "UNKNOWN_KIND" | "INVALID_PARENT"
 *   | "TOO_LARGE" | "SELF_EDGE" | "NO_INCOMING" | "NO_OUTGOING" | "SINGLE_PARENT" | "CYCLE" | "NO_CHANGES"
 *   | "NOT_SIMULATED" | "INVALID_RULE"} DiagramProblem
 */

/** @param {DiagramProblem} problem @param {string} [id] @param {Record<string, unknown>} [details] @returns {never} */
export function reject(problem, id, details) {
  throw new DomainError("DIAGRAM_INVALID", { problem, id, ...details });
}

/**
 * Regra de conexão violada, ou `null`. Usada ao arrastar uma conexão e ao gravar.
 * @param {Diagram} diagram
 * @param {{ id?: string, source: string, target: string }} edge
 * @returns {DiagramProblem | null}
 */
export function connectionProblem(diagram, edge) {
  const type = TYPES[diagram.type];
  const source = diagram.nodes.find((node) => node.id === edge.source);
  const target = diagram.nodes.find((node) => node.id === edge.target);
  if (!source || !target) return "UNKNOWN_NODE";
  if (source === target && !type.selfEdges) return "SELF_EDGE";
  if (kindOf(diagram.type, source.kind)?.outgoing === false) return "NO_OUTGOING";
  if (kindOf(diagram.type, target.kind)?.incoming === false) return "NO_INCOMING";
  if (type.tree) {
    const others = diagram.edges.filter((other) => other.id !== edge.id);
    if (others.some((other) => other.target === edge.target)) return "SINGLE_PARENT";
    const parents = new Map(others.map((other) => [other.target, other.source]));
    if (climbsTo(parents, edge.source, edge.target)) return "CYCLE";
  }
  return null;
}

/**
 * Diz se, subindo pelos pais a partir de `from`, chega-se a `goal`.
 * @param {Map<string, string | null>} parents @param {string} from @param {string} goal
 */
function climbsTo(parents, from, goal) {
  const seen = new Set();
  /** @type {string | null | undefined} */
  let current = from;
  while (current && !seen.has(current)) {
    if (current === goal) return true;
    seen.add(current);
    current = parents.get(current);
  }
  return false;
}

/** Confere o diagrama inteiro. Lança no primeiro problema. @param {Diagram} diagram */
export function assertValidDiagram(diagram) {
  const { nodes, edges } = diagram;
  const type = TYPES[diagram.type];
  if (nodes.length > MAX_NODES || edges.length > MAX_EDGES) reject("TOO_LARGE");
  const byId = new Map(nodes.map((node) => [node.id, node]));
  if (byId.size !== nodes.length) reject("DUPLICATE_ID");
  if (new Set(edges.map((edge) => edge.id)).size !== edges.length) reject("DUPLICATE_ID");

  const groups = new Map(nodes.map((node) => [node.id, node.parentId]));
  for (const node of nodes) {
    if (!kindOf(diagram.type, node.kind)) reject("UNKNOWN_KIND", node.id);
    if (node.behavior && !type.simulated) reject("NOT_SIMULATED", node.id);
    if (node.parentId === null) continue;
    const parent = byId.get(node.parentId);
    if (!parent || !kindOf(diagram.type, parent.kind)?.container) reject("INVALID_PARENT", node.id);
    if (climbsTo(groups, node.parentId, node.id)) reject("INVALID_PARENT", node.id);
  }

  const origins = new Map();
  for (const edge of edges) {
    const source = byId.get(edge.source);
    const target = byId.get(edge.target);
    if (!source || !target) return reject("UNKNOWN_NODE", edge.id);
    if (edge.behavior && !type.simulated) reject("NOT_SIMULATED", edge.id);
    if (source === target && !type.selfEdges) reject("SELF_EDGE", edge.id);
    if (kindOf(diagram.type, source.kind)?.outgoing === false) reject("NO_OUTGOING", edge.id);
    if (kindOf(diagram.type, target.kind)?.incoming === false) reject("NO_INCOMING", edge.id);
    if (type.tree) {
      if (origins.has(target.id)) reject("SINGLE_PARENT", edge.id);
      if (climbsTo(origins, source.id, target.id)) reject("CYCLE", edge.id);
      origins.set(target.id, source.id);
    }
  }
}

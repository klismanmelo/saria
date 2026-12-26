import { kindOf } from "../diagrams/types.js";

/** @typedef {import("../diagrams/schema.js").Diagram} Diagram */
/** @typedef {import("../diagrams/schema.js").DiagramNode} DiagramNode */
/** @typedef {import("../diagrams/schema.js").DiagramEdge} DiagramEdge */
/** @typedef {import("./schema.js").Rule} Rule */

/**
 * @typedef {"NOT_FLOWCHART" | "NO_START" | "MANY_STARTS" | "DEAD_END" | "AMBIGUOUS" | "AMBIGUOUS_FAILURE" | "GROUP_IN_PATH"
 *   | "UNKNOWN_FIELD" | "UNREACHABLE" | "NO_FALLBACK"} FlowProblemCode
 */
/**
 * @typedef {object} FlowProblem
 * @property {FlowProblemCode} code
 * @property {boolean} blocking impede a simulação; os outros são só avisos
 * @property {string | null} nodeId onde corrigir
 * @property {string} [field]
 */

const WARNINGS = new Set(["UNREACHABLE", "NO_FALLBACK"]);
export const START = "flow.start";
export const END = "flow.end";

/** Grupos organizam o desenho, mas não são etapas. @param {Diagram} diagram */
export const stepsOf = (diagram) => diagram.nodes.filter((node) => !kindOf(diagram.type, node.kind)?.container);

/** Saídas de uma etapa, na ordem em que as condições são testadas. @param {Diagram} diagram @param {string} nodeId */
export function exitsOf(diagram, nodeId) {
  const exits = diagram.edges.filter((edge) => edge.source === nodeId);
  const position = (/** @type {DiagramEdge} */ edge) => edge.behavior?.order ?? 0;
  const success = exits.filter((edge) => edge.behavior?.on !== "failure");
  return {
    conditional: success.filter((edge) => edge.behavior?.when).sort((a, b) => position(a) - position(b)),
    /** Sem condição: vale quando nenhuma outra serve. */
    fallback: success.filter((edge) => !edge.behavior?.when),
    failure: exits.filter((edge) => edge.behavior?.on === "failure"),
  };
}

/** @param {Rule} rule */
const fieldsIn = (rule) =>
  rule.conditions.flatMap(({ field, value, upTo }) => [field, ...[value, upTo].flatMap((operand) => (operand && "ref" in operand ? [operand.ref] : []))]);

/** Campos que o fluxo recebe ou produz, com o tipo quando ele foi declarado. @param {Diagram} diagram */
export function knownFields(diagram) {
  /** @type {Map<string, import("./schema.js").ValueType | null>} */
  const fields = new Map();
  for (const { behavior } of diagram.nodes) {
    for (const { name, type } of behavior?.inputs ?? []) fields.set(name, fields.get(name) ?? type);
    for (const { target, op } of behavior?.transforms ?? []) if (op !== "remove" && !fields.has(target)) fields.set(target, null);
  }
  return fields;
}

/** Entradas que a pessoa preenche antes de simular. @param {Diagram} diagram */
export const startInputs = (diagram) => diagram.nodes.find((node) => node.kind === START)?.behavior?.inputs ?? [];

/** O que falta ou está ambíguo no fluxo, antes de executar. @param {Diagram} diagram @returns {FlowProblem[]} */
export function checkFlow(diagram) {
  /** @type {FlowProblem[]} */
  const problems = [];
  /** @param {FlowProblemCode} code @param {string | null} [nodeId] @param {string} [field] */
  const report = (code, nodeId = null, field) =>
    problems.push({ code, blocking: !WARNINGS.has(code), nodeId, ...(field !== undefined && { field }) });

  if (diagram.type !== "flowchart") {
    report("NOT_FLOWCHART");
    return problems;
  }
  const steps = stepsOf(diagram);
  const byId = new Map(steps.map((node) => [node.id, node]));
  const starts = steps.filter((node) => node.kind === START);
  if (starts.length === 0) {
    report("NO_START");
    return problems;
  }
  if (starts.length > 1) for (const { id } of starts) report("MANY_STARTS", id);

  const reached = new Set(starts.map((node) => node.id));
  /** @type {Map<string, DiagramEdge[]>} */
  const outgoing = new Map();
  for (const edge of diagram.edges) outgoing.set(edge.source, [...(outgoing.get(edge.source) ?? []), edge]);
  for (const id of reached) {
    for (const { target } of outgoing.get(id) ?? []) {
      if (byId.has(target)) reached.add(target);
      else report("GROUP_IN_PATH", id);
    }
  }
  const fields = startFields(steps.filter((node) => reached.has(node.id)));
  for (const node of steps) {
    if (!reached.has(node.id)) {
      report("UNREACHABLE", node.id);
      continue;
    }
    const { conditional, fallback, failure } = exitsOf({ ...diagram, edges: outgoing.get(node.id) ?? [] }, node.id);
    if (fallback.length > 1) report("AMBIGUOUS", node.id);
    if (failure.length > 1) report("AMBIGUOUS_FAILURE", node.id);
    if (node.kind !== END && fallback.length === 0) report(conditional.length ? "NO_FALLBACK" : "DEAD_END", node.id);
    const used = [
      ...(node.behavior?.validations ?? []).flatMap(({ rule }) => fieldsIn(rule)),
      ...(node.behavior?.transforms ?? []).flatMap(({ a, b }) => [a, b].flatMap((operand) => (operand && "ref" in operand ? [operand.ref] : []))),
      ...conditional.flatMap(({ behavior }) => (behavior?.when ? fieldsIn(behavior.when) : [])),
    ];
    for (const field of new Set(used)) if (!fields.has(field)) report("UNKNOWN_FIELD", node.id, field);
  }
  return problems;
}

/**
 * Nomes que podem existir durante a execução: só o que o início recebe e o que
 * alguma etapa produz. @param {DiagramNode[]} steps
 */
function startFields(steps) {
  return new Set(
    steps.flatMap(({ kind, behavior }) => [
      ...(kind === START ? (behavior?.inputs ?? []).map(({ name }) => name) : []),
      ...(behavior?.transforms ?? []).filter(({ op }) => op !== "remove").map(({ target }) => target),
    ]),
  );
}

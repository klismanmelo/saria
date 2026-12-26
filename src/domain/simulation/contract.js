import { z } from "zod";
import { reject } from "../diagrams/rules.js";
import { sameContent } from "../same.js";
import {
  FIELD_NAME,
  OPERATORS,
  OPERATOR_ARITY,
  TRANSFORMS,
  TRANSFORM_ARITY,
  VALUE_TYPES,
  edgeBehaviorSchema,
  isDate,
  nodeBehaviorSchema,
} from "./schema.js";

/**
 * Forma escrita das regras, usada pela IA e pelo formulário do editor: todo valor
 * é um texto com o tipo ao lado, sem campos opcionais nem objetos de chaves
 * livres. Aqui ela vira regra de verdade, ou uma lista do que está errado.
 */

/** @typedef {import("../diagrams/schema.js").Diagram} Diagram */
/** @typedef {import("../diagrams/schema.js").Operation} Operation */
/** @typedef {import("./schema.js").Value} Value */
/** @typedef {import("./schema.js").ValueType} ValueType */
/** @typedef {import("./schema.js").NodeBehavior} NodeBehavior */
/** @typedef {import("./schema.js").EdgeBehavior} EdgeBehavior */

const operand = z.strictObject({ kind: z.enum(["none", "field", ...VALUE_TYPES]), value: z.string() });
const condition = z.strictObject({ field: z.string(), op: z.enum(OPERATORS), value: operand, up_to: operand });
const match = z.enum(["all", "any"]);
const nodeRules = z.strictObject({
  id: z.string(),
  inputs: z.array(z.strictObject({ name: z.string(), type: z.enum(VALUE_TYPES), required: z.boolean() })),
  validations: z.array(z.strictObject({ match, conditions: z.array(condition), message: z.string() })),
  transforms: z.array(z.strictObject({ target: z.string(), op: z.enum(TRANSFORMS), a: operand, b: operand })),
});
const edgeRules = z.strictObject({
  id: z.string(),
  on: z.enum(["success", "failure"]),
  order: z.number(),
  match,
  conditions: z.array(condition),
});

export const rulesProposal = z.strictObject({
  diagram_id: z.string(),
  summary: z.string(),
  nodes: z.array(nodeRules),
  edges: z.array(edgeRules),
});

/** @typedef {z.output<typeof operand>} WrittenOperand */
/** @typedef {z.output<typeof condition>} WrittenCondition */
/** @typedef {z.output<typeof nodeRules>} NodeRules */
/** @typedef {z.output<typeof edgeRules>} EdgeRules */
/** @typedef {z.output<typeof rulesProposal>} RulesProposal */
/** @typedef {"FIELD_NAME" | "REPEATED" | "VALUE" | "NUMBER" | "DATE" | "BOOLEAN" | "MESSAGE" | "CONDITIONS" | "LIMIT"} IssueCode */
/** @typedef {{ path: string, code: IssueCode }} Issue */
/** @typedef {{ format: (value: number) => string, parse: (text: string) => number }} Numbers como os números são escritos */

/** Números como em JSON, para a IA. O formulário usa a escrita brasileira. @type {Numbers} */
export const plainNumbers = { format: String, parse: (text) => (/^-?\d+(\.\d+)?$/.test(text) ? Number(text) : NaN) };

/** @type {WrittenOperand} */
export const NO_OPERAND = { kind: "none", value: "" };

/** Lê um valor escrito. Devolve o código do problema se não servir. @param {ValueType} type @param {string} written @param {Numbers} numbers @returns {{ value: Value } | { code: IssueCode }} */
export function readValue(type, written, numbers) {
  const text = written.trim();
  switch (type) {
    case "text":
      return text ? { value: text } : { code: "VALUE" };
    case "number": {
      const number = numbers.parse(text);
      return Number.isFinite(number) ? { value: number } : { code: "NUMBER" };
    }
    case "boolean":
      return text === "true" || text === "false" ? { value: text === "true" } : { code: "BOOLEAN" };
    case "date":
      return isDate(text) ? { value: text } : { code: "DATE" };
    case "list": {
      const items = text.split(";").map((item) => item.trim()).filter(Boolean);
      if (items.length === 0) return { code: "VALUE" };
      // Códigos como "007" e números longos demais para a precisão continuam texto.
      const isCode = (/** @type {string} */ item) => /^-?0\d/.test(item) || item.length > 15;
      return { value: items.map((item) => (isCode(item) || !Number.isFinite(numbers.parse(item)) ? item : numbers.parse(item))) };
    }
  }
}

/** @param {Value} value @param {Numbers} numbers @returns {WrittenOperand} */
export function writeValue(value, numbers) {
  const write = (/** @type {string | number} */ item) => (typeof item === "number" ? numbers.format(item) : item);
  if (Array.isArray(value)) return { kind: "list", value: value.map(write).join("; ") };
  if (typeof value === "number") return { kind: "number", value: write(value) };
  if (typeof value === "boolean") return { kind: "boolean", value: String(value) };
  return { kind: isDate(value) ? "date" : "text", value };
}

/** Lê as partes escritas e junta os problemas com o caminho de cada um. @param {Numbers} numbers */
function createReader(numbers) {
  /** @type {Issue[]} */
  const issues = [];
  /** @param {string} path @param {IssueCode} code */
  const report = (path, code) => void issues.push({ path, code });
  /** @param {string} written @param {string} path */
  const name = (written, path) => {
    const text = written.trim();
    if (!FIELD_NAME.test(text) || text.length > 80) report(path, "FIELD_NAME");
    return text;
  };
  /** @param {WrittenOperand} written @param {string} path @param {boolean} needed */
  const operandOf = ({ kind, value }, path, needed) => {
    if (!needed) return null;
    if (kind === "none") return report(path, "VALUE"), null;
    if (kind === "field") return { ref: name(value, path) };
    const read = readValue(kind, value, numbers);
    if ("value" in read) return read;
    report(path, read.code);
    return null;
  };
  /** @param {{ match: "all" | "any", conditions: WrittenCondition[] }} written @param {string} path */
  const rule = ({ match: how, conditions }, path) => {
    if (conditions.length === 0) report(path, "CONDITIONS");
    return {
      match: how,
      conditions: conditions.map(({ field, op, value, up_to: upTo }, i) => ({
        field: name(field, `${path}.${i}.field`),
        op,
        value: operandOf(value, `${path}.${i}.value`, OPERATOR_ARITY[op] > 0),
        upTo: operandOf(upTo, `${path}.${i}.up_to`, OPERATOR_ARITY[op] > 1),
      })),
    };
  };
  /** @template T @param {z.ZodType<T>} schema @param {unknown} value @returns {{ value: T, issues: [] } | { value: null, issues: Issue[] }} */
  const finish = (schema, value) => {
    if (issues.length) return { value: null, issues };
    const parsed = schema.safeParse(value);
    if (parsed.success) return { value: parsed.data, issues: [] };
    return { value: null, issues: parsed.error.issues.map(({ path }) => ({ path: path.join("."), code: "LIMIT" })) };
  };
  return { report, name, operandOf, rule, finish };
}

/** @param {Omit<NodeRules, "id">} written @param {Numbers} [numbers] */
export function readNodeRules({ inputs, validations, transforms }, numbers = plainNumbers) {
  const read = createReader(numbers);
  const names = inputs.map(({ name }, i) => read.name(name, `inputs.${i}.name`));
  names.forEach((name, i) => names.indexOf(name) < i && read.report(`inputs.${i}.name`, "REPEATED"));
  const behavior = {
    inputs: inputs.map(({ type, required }, i) => ({ name: names[i], type, required })),
    validations: validations.map((validation, i) => {
      const message = validation.message.trim();
      if (!message) read.report(`validations.${i}.message`, "MESSAGE");
      return { rule: read.rule(validation, `validations.${i}`), message };
    }),
    transforms: transforms.map(({ target, op, a, b }, i) => ({
      target: read.name(target, `transforms.${i}.target`),
      op,
      a: read.operandOf(a, `transforms.${i}.a`, TRANSFORM_ARITY[op] > 0),
      b: read.operandOf(b, `transforms.${i}.b`, TRANSFORM_ARITY[op] > 1),
    })),
  };
  return read.finish(nodeBehaviorSchema, behavior);
}

/** @param {Omit<EdgeRules, "id">} written @param {Numbers} [numbers] */
export function readEdgeRules({ on, order, match: how, conditions }, numbers = plainNumbers) {
  const read = createReader(numbers);
  const when = on === "success" && conditions.length ? read.rule({ match: how, conditions }, "conditions") : null;
  return read.finish(edgeBehaviorSchema, { on, order, when });
}

/** @param {import("./schema.js").Operand | null} operand @param {Numbers} numbers @returns {WrittenOperand} */
const writeOperand = (operand, numbers) =>
  operand === null ? NO_OPERAND : "ref" in operand ? { kind: "field", value: operand.ref } : writeValue(operand.value, numbers);

/** @param {import("./schema.js").Rule | null} rule @param {Numbers} numbers */
const writeRule = (rule, numbers) => ({
  match: rule?.match ?? /** @type {const} */ ("all"),
  conditions: (rule?.conditions ?? []).map(({ field, op, value, upTo }) => ({
    field, op, value: writeOperand(value, numbers), up_to: writeOperand(upTo, numbers),
  })),
});

/** @param {NodeBehavior | null | undefined} behavior @param {Numbers} [numbers] @returns {Omit<NodeRules, "id">} */
export const writeNodeRules = (behavior, numbers = plainNumbers) => ({
  inputs: behavior?.inputs ?? [],
  validations: (behavior?.validations ?? []).map(({ rule, message }) => ({ ...writeRule(rule, numbers), message })),
  transforms: (behavior?.transforms ?? []).map(({ target, op, a, b }) => ({ target, op, a: writeOperand(a, numbers), b: writeOperand(b, numbers) })),
});

/** @param {EdgeBehavior | null | undefined} behavior @param {Numbers} [numbers] @returns {Omit<EdgeRules, "id">} */
export const writeEdgeRules = (behavior, numbers = plainNumbers) => ({
  on: behavior?.on ?? "success",
  order: behavior?.order ?? 0,
  ...writeRule(behavior?.when ?? null, numbers),
});

/** Sem nada dentro, a etapa volta a não ter regras. @param {NodeBehavior} behavior @returns {NodeBehavior | null} */
export const orNothing = (behavior) => (Object.values(behavior).some((list) => list.length) ? behavior : null);
/** O comum: seguir em frente, sem condição. @param {EdgeBehavior} behavior @returns {EdgeBehavior | null} */
export const orPlain = (behavior) => (behavior.on === "success" && !behavior.when ? null : behavior);

/** Só o que muda de verdade vira operação. @param {Diagram} diagram @param {string} id @param {NodeBehavior} next @returns {Operation[]} */
export function setNodeRules(diagram, id, next) {
  const node = diagram.nodes.find((other) => other.id === id) ?? reject("UNKNOWN_NODE", id);
  const behavior = orNothing(next);
  return sameContent(node.behavior, behavior) ? [] : [{ op: "node.update", id, patch: { behavior } }];
}

/** @param {Diagram} diagram @param {string} id @param {EdgeBehavior} next @returns {Operation[]} */
export function setEdgeRules(diagram, id, next) {
  const edge = diagram.edges.find((other) => other.id === id) ?? reject("UNKNOWN_EDGE", id);
  const behavior = orPlain(next);
  return sameContent(edge.behavior, behavior) ? [] : [{ op: "edge.update", id, patch: { behavior } }];
}

/** Converte a proposta de regras da IA em operações do editor. @param {Diagram} diagram @param {Pick<RulesProposal, "nodes" | "edges">} proposal @returns {Operation[]} */
export function rulesToOperations(diagram, { nodes, edges }) {
  /** @template T @param {string} id @param {{ value: T | null, issues: Issue[] }} read @returns {T} */
  const valid = (id, { value, issues }) => value ?? reject("INVALID_RULE", id, { issues });
  return [
    ...nodes.flatMap(({ id, ...written }) => setNodeRules(diagram, id, valid(id, readNodeRules(written)))),
    ...edges.flatMap(({ id, ...written }) => setEdgeRules(diagram, id, valid(id, readEdgeRules(written)))),
  ];
}

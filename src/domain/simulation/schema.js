import { z } from "zod";

/**
 * Regras da simulação como dados. Nada aqui é código: o motor interpreta uma
 * lista fechada de operadores, e o que não está nela não existe.
 */

export const TEXT_MAX = 2000;
export const LIST_MAX = 200;
export const FIELD_NAME = /^\p{L}[\p{L}\p{N}_]*(\.\p{L}[\p{L}\p{N}_]*)*$/u;

export const VALUE_TYPES = /** @type {const} */ (["text", "number", "boolean", "date", "list"]);
export const OPERATORS = /** @type {const} */ ([
  "eq", "ne", "gt", "gte", "lt", "lte", "between", "contains", "startsWith", "endsWith", "in", "empty", "filled",
]);
export const TRANSFORMS = /** @type {const} */ (["set", "add", "subtract", "multiply", "divide", "round", "concat", "remove"]);

/** Quantos valores cada operação compara ou usa, além do próprio campo. */
export const OPERATOR_ARITY = /** @type {Record<Operator, 0 | 1 | 2>} */ ({
  ...Object.fromEntries(OPERATORS.map((op) => [op, 1])), between: 2, empty: 0, filled: 0,
});
export const TRANSFORM_ARITY = /** @type {Record<TransformOp, 0 | 1 | 2>} */ ({
  ...Object.fromEntries(TRANSFORMS.map((op) => [op, 2])), set: 1, remove: 0,
});

/** Um nome com pontos, como `pedido.valor`, continua sendo um nome só. */
export const fieldName = z.string().max(80).regex(FIELD_NAME);
const scalar = z.union([z.string().max(TEXT_MAX), z.number()]);
/** Datas são textos no formato AAAA-MM-DD. */
export const valueSchema = z.union([scalar, z.boolean(), z.array(scalar).max(LIST_MAX)]);
const operand = z.union([z.strictObject({ ref: fieldName }), z.strictObject({ value: valueSchema })]);

const condition = z
  .strictObject({ field: fieldName, op: z.enum(OPERATORS), value: operand.nullable(), upTo: operand.nullable() })
  .refine(({ op, value, upTo }) => (value !== null) === OPERATOR_ARITY[op] > 0 && (upTo !== null) === OPERATOR_ARITY[op] > 1);
export const ruleSchema = z.strictObject({ match: z.enum(["all", "any"]), conditions: z.array(condition).min(1).max(20) });

const transform = z
  .strictObject({ target: fieldName, op: z.enum(TRANSFORMS), a: operand.nullable(), b: operand.nullable() })
  .refine(({ op, a, b }) => (a !== null) === TRANSFORM_ARITY[op] > 0 && (b !== null) === TRANSFORM_ARITY[op] > 1);

/** O que uma etapa espera, confere e produz. */
export const nodeBehaviorSchema = z.strictObject({
  inputs: z.array(z.strictObject({ name: fieldName, type: z.enum(VALUE_TYPES), required: z.boolean() })).max(40),
  validations: z.array(z.strictObject({ rule: ruleSchema, message: z.string().min(1).max(200) })).max(20),
  transforms: z.array(transform).max(30),
});

/**
 * Quando seguir por uma conexão. Sem condição, é o caminho para quando nenhuma
 * outra serve. `failure` é o caminho de quando a etapa falha.
 */
export const edgeBehaviorSchema = z
  .strictObject({ on: z.enum(["success", "failure"]), order: z.int().min(0).max(1000), when: ruleSchema.nullable() })
  .refine(({ on, when }) => on === "success" || when === null);

const inputs = z.record(fieldName, valueSchema).refine((value) => Object.keys(value).length <= 40);
const failures = z.array(z.string().max(64)).max(1000);
export const runSchema = z.strictObject({
  inputs,
  /** Etapas que devem falhar de propósito. */
  failures: failures.default([]),
  /** Nome do cenário usado, só para reconhecer no histórico. */
  scenario: z.string().max(80).nullable().default(null),
});
export const scenarioSchema = z.strictObject({
  name: z
    .string()
    .transform((value) => value.trim().replace(/\s+/g, " "))
    .pipe(z.string().min(1, "NAME_REQUIRED").max(80, "NAME_TOO_LONG")),
  inputs,
  failures: failures.default([]),
});

/** @typedef {(typeof VALUE_TYPES)[number]} ValueType */
/** @typedef {(typeof OPERATORS)[number]} Operator */
/** @typedef {(typeof TRANSFORMS)[number]} TransformOp */
/** @typedef {z.output<typeof valueSchema>} Value */
/** @typedef {z.output<typeof operand>} Operand */
/** @typedef {z.output<typeof condition>} Condition */
/** @typedef {z.output<typeof ruleSchema>} Rule */
/** @typedef {z.output<typeof transform>} Transform */
/** @typedef {z.output<typeof nodeBehaviorSchema>} NodeBehavior */
/** @typedef {z.output<typeof edgeBehaviorSchema>} EdgeBehavior */
/** @typedef {z.output<typeof runSchema>} RunInput */

/** @param {string} text */
export function isDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

/** @param {Value} value @returns {ValueType} */
export const typeOf = (value) =>
  Array.isArray(value) ? "list" : typeof value === "number" ? "number" : typeof value === "boolean" ? "boolean" : isDate(value) ? "date" : "text";

/** Uma data também é um texto; o contrário precisa do formato certo. @param {Value} value @param {ValueType} type */
export const hasType = (value, type) => typeOf(value) === type || (type === "text" && typeof value === "string");

/** @param {Value | undefined} value @returns {value is undefined | "" | []} */
export const isEmpty = (value) => value === undefined || value === "" || (Array.isArray(value) && value.length === 0);

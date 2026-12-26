import { TEXT_MAX, hasType, isEmpty, typeOf } from "./schema.js";

/** @typedef {import("./schema.js").Value} Value */
/** @typedef {import("./schema.js").ValueType} ValueType */
/** @typedef {import("./schema.js").Operand} Operand */
/** @typedef {import("./schema.js").Condition} Condition */
/** @typedef {import("./schema.js").Rule} Rule */
/** @typedef {import("./schema.js").Transform} Transform */
/** @typedef {ReadonlyMap<string, Value>} Data valores conhecidos em um momento da execução */

/**
 * Por que uma etapa falhou. `field` é o nome envolvido, ou `null` se o problema
 * está em um valor escrito na própria regra.
 * @typedef {{ code: "MISSING" | "ORDER" | "DIVISION_BY_ZERO" | "TOO_LONG" | "NUMBER_LIMIT", field: string | null }
 *   | { code: "TYPE", field: string | null, expected: ValueType, actual: ValueType }
 *   | { code: "VALIDATION", message: string }
 *   | { code: "FORCED" | "NO_TRANSITION" }} Failure
 */

/**
 * @typedef {object} ConditionResult
 * @property {string} field
 * @property {import("./schema.js").Operator} op
 * @property {Value | null} actual valor encontrado
 * @property {Value | null} expected
 * @property {Value | null} upTo
 * @property {boolean | null} passed `null` se não precisou ser avaliada ou não pôde
 */
/** @typedef {{ match: "all" | "any", passed: boolean, conditions: ConditionResult[], failure: Failure | null }} RuleResult */

/** Interrompe a etapa com um motivo. Nunca sai do motor. */
export class StepFailure extends Error {
  /** @param {Failure} failure */
  constructor(failure) {
    super(failure.code);
    this.failure = failure;
  }
}
/** @param {Failure} failure @returns {never} */
const fail = (failure) => {
  throw new StepFailure(failure);
};

/** Versão curta para o registro. @param {Value | undefined} value @returns {Value | null} */
export const brief = (value) => {
  if (value === undefined) return null;
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => (typeof item === "string" ? cut(item) : item));
  return typeof value === "string" ? cut(value) : value;
};
/** @param {string} text */
const cut = (text) => (text.length > 200 ? `${text.slice(0, 199)}…` : text);

/** @typedef {{ value: Value, field: string | null }} Resolved */
/** @param {Operand | null} operand @param {Data} data @returns {Resolved} */
function resolve(operand, data) {
  if (operand === null) throw new Error("A operação precisa de um valor.");
  if ("value" in operand) return { value: operand.value, field: null };
  const value = data.get(operand.ref);
  return isEmpty(value) ? fail({ code: "MISSING", field: operand.ref }) : { value, field: operand.ref };
}

/** @param {Resolved} resolved @param {ValueType} type */
function expectType({ value, field }, type) {
  if (!hasType(value, type)) fail({ code: "TYPE", field, expected: type, actual: typeOf(value) });
}

/** Nada é convertido em silêncio: tipos diferentes são uma falha explicada. @param {Resolved} left @param {Resolved} right */
function sameType(left, right) {
  if (typeof left.value !== typeof right.value || Array.isArray(left.value) !== Array.isArray(right.value)) {
    fail({ code: "TYPE", field: left.field, expected: typeOf(right.value), actual: typeOf(left.value) });
  }
}

/** Negativo, zero ou positivo. Só números e datas têm ordem. @param {Resolved} left @param {Resolved} right */
function order(left, right) {
  sameType(left, right);
  const [a, b] = [left.value, right.value];
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeOf(a) !== "date" || typeOf(b) !== "date") return fail({ code: "ORDER", field: left.field });
  return a < b ? -1 : a > b ? 1 : 0;
}

/** @param {Resolved} left @param {Resolved} right */
function equal(left, right) {
  sameType(left, right);
  return JSON.stringify(left.value) === JSON.stringify(right.value);
}

/** @param {Resolved} list @param {Resolved} item */
function includes(list, item) {
  const values = /** @type {(string | number)[]} */ (list.value);
  const { value } = item;
  const [first] = values;
  if (first !== undefined && !values.some((other) => typeof other === typeof value)) {
    fail({ code: "TYPE", field: item.field ?? list.field, expected: typeOf(first), actual: typeOf(value) });
  }
  return values.some((other) => other === value);
}

/** @param {Condition} condition @param {ConditionResult} result @param {Data} data */
function check({ field, op, value: right, upTo }, result, data) {
  if (op === "empty") return isEmpty(data.get(field));
  if (op === "filled") return !isEmpty(data.get(field));
  const left = resolve({ ref: field }, data);
  const expected = resolve(right, data);
  result.expected = brief(expected.value);
  switch (op) {
    case "eq": return equal(left, expected);
    case "ne": return !equal(left, expected);
    case "gt": return order(left, expected) > 0;
    case "gte": return order(left, expected) >= 0;
    case "lt": return order(left, expected) < 0;
    case "lte": return order(left, expected) <= 0;
    case "between": {
      const last = resolve(upTo, data);
      result.upTo = brief(last.value);
      const [from, to] = [order(left, expected), order(left, last)];
      return from >= 0 && to <= 0;
    }
    case "in":
      expectType(expected, "list");
      return includes(expected, left);
    case "contains":
      if (Array.isArray(left.value)) return includes(left, expected);
  }
  expectType(left, "text");
  expectType(expected, "text");
  const [text, part] = [String(left.value), String(expected.value)];
  return op === "contains" ? text.includes(part) : op === "startsWith" ? text.startsWith(part) : text.endsWith(part);
}

/**
 * Avalia as condições na ordem e para assim que o resultado está decidido. Assim,
 * "está preenchido" protege a comparação que vem depois.
 * @param {Rule} rule @param {Data} data @returns {RuleResult}
 */
export function evaluate({ match, conditions }, data) {
  const decisive = match === "any";
  /** @type {Failure | null} */
  let failure = null;
  let decided = false;
  const results = conditions.map((condition) => {
    /** @type {ConditionResult} */
    const result = { field: condition.field, op: condition.op, actual: null, expected: null, upTo: null, passed: null };
    if (decided || failure) return result;
    result.actual = brief(data.get(condition.field));
    try {
      result.passed = check(condition, result, data);
      decided = result.passed === decisive;
    } catch (error) {
      if (!(error instanceof StepFailure)) throw error;
      failure = error.failure;
    }
    return result;
  });
  return { match, passed: !failure && decided === decisive, conditions: results, failure };
}

/** Tira o ruído do ponto flutuante: 0,1 + 0,2 é 0,3. @param {number} value */
const clean = (value) => Number(value.toPrecision(15));

/** Valor produzido. `undefined` remove o campo. @param {Transform} transform @param {Data} data @returns {Value | undefined} */
export function produce({ target, op, a, b }, data) {
  if (op === "remove") return undefined;
  const first = resolve(a, data);
  if (op === "set") return first.value;
  const second = resolve(b, data);
  if (op === "concat") {
    for (const part of [first, second]) if (typeof part.value !== "number") expectType(part, "text");
    const text = `${first.value}${second.value}`;
    return text.length > TEXT_MAX ? fail({ code: "TOO_LONG", field: target }) : text;
  }
  expectType(first, "number");
  expectType(second, "number");
  const result = calculate(op, Number(first.value), Number(second.value), target);
  return Number.isFinite(result) ? result : fail({ code: "NUMBER_LIMIT", field: target });
}

/** @param {"add" | "subtract" | "multiply" | "divide" | "round"} op @param {number} a @param {number} b @param {string} target */
function calculate(op, a, b, target) {
  switch (op) {
    case "add": return clean(a + b);
    case "subtract": return clean(a - b);
    case "multiply": return clean(a * b);
    case "divide": return b === 0 ? fail({ code: "DIVISION_BY_ZERO", field: target }) : clean(a / b);
    case "round": {
      const factor = 10 ** Math.min(Math.max(Math.trunc(b), 0), 10);
      return clean((Math.sign(a) * Math.round(clean(Math.abs(a) * factor))) / factor);
    }
  }
}

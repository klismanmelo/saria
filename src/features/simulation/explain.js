import { isDate } from "#src/domain/simulation/schema.js";
import { receivedAt } from "#src/domain/simulation/engine.js";
import { t } from "#src/messages/pt-br.js";

/** Regras e resultados em palavras. A tela e a IA leem as mesmas frases. */

/** @typedef {import("#src/domain/diagrams/schema.js").Diagram} Diagram */
/** @typedef {import("#src/domain/simulation/schema.js").Value} Value */
/** @typedef {import("#src/domain/simulation/schema.js").Operand} Operand */
/** @typedef {import("#src/domain/simulation/schema.js").Rule} Rule */
/** @typedef {import("#src/domain/simulation/schema.js").EdgeBehavior} EdgeBehavior */
/** @typedef {import("#src/domain/simulation/schema.js").NodeBehavior} NodeBehavior */
/** @typedef {import("#src/domain/simulation/rules.js").Failure} Failure */
/** @typedef {import("#src/domain/simulation/rules.js").ConditionResult} ConditionResult */
/** @typedef {import("#src/domain/simulation/rules.js").RuleResult} RuleResult */
/** @typedef {import("#src/domain/simulation/engine.js").Step} Step */
/** @typedef {import("#src/domain/simulation/engine.js").SimulationResult} SimulationResult */

const text = t.simulation;

/** @type {import("#src/domain/simulation/contract.js").Numbers} */
export const localNumbers = {
  format: (value) => value.toLocaleString("pt-BR", { useGrouping: false, maximumFractionDigits: 15 }),
  parse: (written) => {
    if (!/^-?\d[\d.]*(,\d+)?$/.test(written)) return NaN;
    // "1.500" é mil e quinhentos; "10.5" só pode ser dez e meio.
    const grouped = /^-?[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(written);
    return Number((grouped || written.includes(",") ? written.replaceAll(".", "") : written).replace(",", "."));
  },
};

/** @param {Value | null | undefined} value @returns {string} */
export function formatValue(value) {
  if (value === null || value === undefined || value === "") return text.nothing;
  if (Array.isArray(value)) return value.length ? value.map(formatValue).join(", ") : text.nothing;
  if (typeof value === "number") return value.toLocaleString("pt-BR", { maximumFractionDigits: 15 });
  if (typeof value === "boolean") return (value ? text.yes : text.no).toLowerCase();
  return isDate(value) ? value.split("-").reverse().join("/") : `“${value}”`;
}

/** @param {Operand | null} operand */
const describeOperand = (operand) => (operand === null ? "" : "ref" in operand ? operand.ref : formatValue(operand.value));

/** @param {string} left @param {import("#src/domain/simulation/schema.js").Operator} op @param {string} value @param {string} upTo */
const comparison = (left, op, value, upTo) => [left, text.operators[op], value, upTo && text.and.trim(), upTo].filter(Boolean).join(" ");

/** @param {Rule} rule */
export const describeRule = ({ match, conditions }) =>
  conditions
    .map(({ field, op, value, upTo }) => comparison(field, op, describeOperand(value), describeOperand(upTo)))
    .join(match === "all" ? text.and : text.or);

/** @param {import("#src/domain/simulation/schema.js").Transform} transform */
export const describeTransform = ({ target, op, a, b }) => text.transformed[op](target, describeOperand(a), describeOperand(b));

/** Regras de uma etapa, uma por linha. @param {NodeBehavior | null | undefined} behavior */
export const describeNodeRules = (behavior) =>
  behavior
    ? [
        ...behavior.inputs.map(({ name, type, required }) => `${text.rules.summary.input} ${name} (${text.types[type].toLowerCase()}${required ? "" : `, ${text.optional}`})`),
        ...behavior.validations.map(({ rule }) => `${text.rules.summary.check} ${describeRule(rule)}`),
        ...behavior.transforms.map(describeTransform),
      ]
    : [];

/** @param {string[]} before @param {string[]} after */
const difference = (before, after) => [
  ...before.filter((line) => !after.includes(line)).map(text.rules.removed),
  ...after.filter((line) => !before.includes(line)).map(text.rules.added),
];

/** @param {NodeBehavior | null | undefined} behavior */
const reviewLines = (behavior) => [
  ...describeNodeRules(behavior && { ...behavior, validations: [] }),
  ...(behavior?.validations ?? []).map(({ rule, message }) => text.rules.checked(describeRule(rule), message)),
];

/** O que muda nas regras de uma etapa, para a revisão. @param {NodeBehavior | null | undefined} before @param {NodeBehavior | null | undefined} after */
export function describeNodeRulesChange(before, after) {
  const lines = difference(reviewLines(before), reviewLines(after));
  return lines.length ? lines : [text.rules.reordered];
}

/** @param {EdgeBehavior | null | undefined} before @param {EdgeBehavior | null | undefined} after */
export function describeEdgeRuleChange(before, after) {
  const [old, next] = [before, after].map((behavior) => describeEdgeRule(behavior) || text.rules.modes.always);
  return old === next ? text.rules.reordered : `${text.rules.when}: ${old} → ${next}`;
}

/** Quando se segue por uma conexão. Vazio se não há nada a dizer. @param {EdgeBehavior | null | undefined} behavior */
export const describeEdgeRule = (behavior) =>
  behavior?.on === "failure" ? text.rules.ifFails : behavior?.when ? `${text.rules.if} ${describeRule(behavior.when)}` : "";

/** O valor real aparece ao lado do nome. @param {ConditionResult} result */
export const describeCondition = ({ field, op, actual, expected, upTo }) =>
  comparison(
    op === "empty" || op === "filled" ? field : `${field} (${formatValue(actual)})`,
    op,
    expected === null ? "" : formatValue(expected),
    upTo === null ? "" : formatValue(upTo),
  );

/** @param {Failure} failure */
export const describeFailure = (failure) =>
  text.failureReasons[failure.code](
    failure.code === "TYPE" ? { ...failure, expected: text.types[failure.expected].toLowerCase(), actual: text.types[failure.actual].toLowerCase() } : failure,
  );

/** Só o que decidiu a favor. @param {RuleResult} result */
const decisive = ({ match, conditions }) =>
  conditions.filter(({ passed }) => passed).map(describeCondition).join(match === "all" ? text.and : text.or);

/** @param {Diagram} flow @returns {(id: string) => string} */
export function namesOf(flow) {
  const names = new Map(flow.nodes.map(({ id, kind, label }) => [id, label || t.diagram.kinds[kind]]));
  return (id) => names.get(id) ?? "";
}

/** Por que o passo seguiu por onde seguiu, em uma frase. @param {Step} step @param {(id: string) => string} nameOf */
export function reasonOf({ next, failure, options }, nameOf) {
  if (!next) return failure ? text.reasons.stopped(describeFailure(failure)) : text.reasons.ended;
  const name = nameOf(next.nodeId);
  if (next.why === "failure" && failure) return text.reasons.failure(name, describeFailure(failure));
  const chosen = options.find(({ edgeId }) => edgeId === next.edgeId);
  if (chosen) return text.reasons.condition(name, decisive(chosen.result));
  return next.why === "otherwise" ? text.reasons.otherwise(name) : text.reasons.only(name);
}

/** @param {SimulationResult} result @param {(id: string) => string} nameOf */
export function conclusionOf({ outcome, steps }, nameOf) {
  const last = steps[steps.length - 1];
  if (outcome === "STOPPED") return text.stopped;
  return last.failure ? text.failedAt(nameOf(last.nodeId), describeFailure(last.failure)) : text.ended(nameOf(last.nodeId));
}

/** @param {import("#src/domain/simulation/flow.js").FlowProblem} problem @param {(id: string) => string} nameOf */
export const describeProblem = ({ code, nodeId, field }, nameOf) => text.problems[code](nameOf(nodeId ?? ""), field);

const STEPS_FOR_AI = 60;
/** @param {Iterable<[string, Value | null]>} entries */
const shown = (entries) => Object.fromEntries([...entries].map(([name, value]) => [name, formatValue(value)]));

/**
 * Uma execução como a IA lê: já calculada, com o motivo de cada passo.
 * @param {{ id: string, scenario: string | null, createdAt: Date, flow: Diagram, failures: string[], result: SimulationResult }} execution
 */
export function describeExecution({ id, scenario, createdAt, flow, failures, result }) {
  const nameOf = namesOf(flow);
  const { steps } = result;
  const omitted = Math.max(0, steps.length - STEPS_FOR_AI);
  return JSON.stringify({
    simulation_id: id,
    quando: createdAt,
    ...(scenario && { cenario: scenario }),
    resultado: text.outcomes[result.outcome],
    conclusao: conclusionOf(result, nameOf),
    entradas: shown(Object.entries(result.inputs)),
    ...(failures.length && { falhas_marcadas: failures.map(nameOf) }),
    ...(omitted && { observacao: `Os ${omitted} primeiros passos foram omitidos.` }),
    passos: steps.slice(omitted).map((step, i) => ({
      passo: omitted + i + 1,
      node_id: step.nodeId,
      etapa: nameOf(step.nodeId),
      recebeu: shown(receivedAt(result, omitted + i)),
      ...(step.produced.length && { produziu: shown(step.produced.map(({ name, value }) => [name, value])) }),
      ...(step.validations.length && { validacoes: step.validations.map(({ message, result: rule }) => ({ regra: rule.conditions.map(describeCondition), passou: rule.passed, mensagem: message })) }),
      motivo: reasonOf(step, nameOf),
    })),
    valores_no_fim: shown(Object.entries(result.output)),
  });
}

import { DomainError } from "../errors.js";
import { END, START, checkFlow, exitsOf, stepsOf } from "./flow.js";
import { StepFailure, evaluate, produce } from "./rules.js";
import { hasType, isEmpty, typeOf } from "./schema.js";

/**
 * Motor da simulação: uma função pura. Recebe o fluxo e as entradas e devolve
 * todos os passos. Não consulta banco, rede, relógio, sorteio nem IA, então o
 * mesmo pedido dá sempre o mesmo resultado.
 */

/** Muda quando uma mesma simulação puder dar um resultado diferente. */
export const ENGINE_VERSION = 1;
/** Ciclos são permitidos; os limites impedem uma repetição sem fim. */
export const MAX_STEPS = 1000;
const MAX_RECORD = 500_000;

/** @typedef {import("../diagrams/schema.js").Diagram} Diagram */
/** @typedef {import("../diagrams/schema.js").DiagramNode} DiagramNode */
/** @typedef {import("./schema.js").Value} Value */
/** @typedef {import("./rules.js").Failure} Failure */
/** @typedef {import("./rules.js").RuleResult} RuleResult */
/** @typedef {{ name: string, value: Value | null }} Change `null` quer dizer que o campo foi removido */

/**
 * @typedef {object} Step
 * @property {string} nodeId
 * @property {{ message: string, result: RuleResult }[]} validations
 * @property {Change[]} produced
 * @property {{ edgeId: string, result: RuleResult }[]} options condições testadas para escolher o caminho
 * @property {Failure | null} failure uma etapa que falha não altera nenhum valor
 * @property {{ edgeId: string, nodeId: string, why: "condition" | "otherwise" | "only" | "failure" } | null} next
 */
/**
 * @typedef {object} SimulationResult
 * @property {"COMPLETED" | "FAILED" | "STOPPED"} outcome `STOPPED` quando passou do limite de passos
 * @property {Record<string, Value>} inputs
 * @property {string[]} ignored entradas que o início não declara
 * @property {Step[]} steps
 * @property {Record<string, Value>} output valores no fim
 */

/**
 * @param {Diagram} diagram
 * @param {{ inputs: Record<string, Value>, failures?: string[] }} run
 * @returns {SimulationResult}
 */
export function runFlow(diagram, { inputs, failures = [] }) {
  const problems = checkFlow(diagram).filter(({ blocking }) => blocking);
  if (problems.length) throw new DomainError("SIMULATION_NOT_READY", { problems });

  const nodes = new Map(stepsOf(diagram).map((node) => [node.id, node]));
  const exits = new Map([...nodes.keys()].map((id) => [id, exitsOf(diagram, id)]));
  const forced = new Set(failures);
  let node = /** @type {DiagramNode} */ ([...nodes.values()].find(({ kind }) => kind === START));
  const declared = new Set((node.behavior?.inputs ?? []).map(({ name }) => name));
  /** @type {Map<string, Value>} */
  const data = new Map(Object.entries(inputs).filter(([name, value]) => declared.has(name) && !isEmpty(value)));
  /** @type {Step[]} */
  const steps = [];
  /** @param {SimulationResult["outcome"]} outcome @returns {SimulationResult} */
  const finish = (outcome) => ({ outcome, inputs: accepted, ignored, steps, output: Object.fromEntries(data) });
  const accepted = Object.fromEntries(data);
  const ignored = Object.keys(inputs).filter((name) => !declared.has(name));

  for (let recorded = 0; ; ) {
    if (steps.length === MAX_STEPS || recorded > MAX_RECORD) return finish("STOPPED");
    const paths = /** @type {ReturnType<typeof exitsOf>} */ (exits.get(node.id));
    const step = visit(node, paths, data, forced.has(node.id));
    steps.push(step);
    recorded += JSON.stringify(step).length;
    for (const { name, value } of step.produced) {
      if (value === null) data.delete(name);
      else data.set(name, value);
    }
    if (!step.next) return finish(step.failure ? "FAILED" : "COMPLETED");
    node = /** @type {DiagramNode} */ (nodes.get(step.next.nodeId));
  }
}

/**
 * Sempre na mesma ordem: entradas, validações, transformações e escolha do caminho.
 * @param {DiagramNode} node @param {ReturnType<typeof exitsOf>} paths
 * @param {ReadonlyMap<string, Value>} data @param {boolean} forced @returns {Step}
 */
function visit(node, paths, data, forced) {
  /** @type {Step} */
  const step = { nodeId: node.id, validations: [], produced: [], options: [], failure: null, next: null };
  try {
    if (forced) throw new StepFailure({ code: "FORCED" });
    const { inputs = [], validations = [], transforms = [] } = node.behavior ?? {};
    for (const { name, type, required } of inputs) {
      const value = data.get(name);
      if (isEmpty(value)) {
        if (required) throw new StepFailure({ code: "MISSING", field: name });
      } else if (!hasType(value, type)) throw new StepFailure({ code: "TYPE", field: name, expected: type, actual: typeOf(value) });
    }

    step.validations = validations.map(({ rule, message }) => ({ message, result: evaluate(rule, data) }));
    const broken = step.validations.find(({ result }) => !result.passed);
    if (broken) throw new StepFailure(broken.result.failure ?? { code: "VALIDATION", message: broken.message });

    const next = new Map(data);
    /** @type {Map<string, Change>} */
    const changes = new Map();
    for (const transform of transforms) {
      const value = produce(transform, next);
      if (value === undefined) next.delete(transform.target);
      else next.set(transform.target, value);
      changes.set(transform.target, { name: transform.target, value: value ?? null });
    }

    if (node.kind !== END) step.next = choose(paths, next, step);
    step.produced = [...changes.values()];
  } catch (error) {
    if (!(error instanceof StepFailure)) throw error;
    step.failure = error.failure;
    const [path] = paths.failure;
    step.next = path ? { edgeId: path.id, nodeId: path.target, why: "failure" } : null;
  }
  return step;
}

/** @param {ReturnType<typeof exitsOf>} paths @param {ReadonlyMap<string, Value>} data @param {Step} step @returns {NonNullable<Step["next"]>} */
function choose({ conditional, fallback }, data, step) {
  for (const { id, target, behavior } of conditional) {
    if (!behavior?.when) continue;
    const result = evaluate(behavior.when, data);
    step.options.push({ edgeId: id, result });
    if (result.failure) throw new StepFailure(result.failure);
    if (result.passed) return { edgeId: id, nodeId: target, why: "condition" };
  }
  const [path] = fallback;
  if (!path) throw new StepFailure({ code: "NO_TRANSITION" });
  return { edgeId: path.id, nodeId: path.target, why: conditional.length ? "otherwise" : "only" };
}

/** Valores que a etapa recebeu, refeitos a partir das mudanças anteriores. @param {Pick<SimulationResult, "inputs" | "steps">} result @param {number} index */
export function receivedAt({ inputs, steps }, index) {
  const data = new Map(Object.entries(inputs));
  for (const { produced } of steps.slice(0, index)) {
    for (const { name, value } of produced) {
      if (value === null) data.delete(name);
      else data.set(name, value);
    }
  }
  return data;
}

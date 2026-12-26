import { z } from "zod";
import { DomainError } from "#src/domain/errors.js";
import { plainNumbers, readValue } from "#src/domain/simulation/contract.js";
import { ENGINE_VERSION, runFlow } from "#src/domain/simulation/engine.js";
import { startInputs } from "#src/domain/simulation/flow.js";
import { runSchema, scenarioSchema } from "#src/domain/simulation/schema.js";
import { getDiagram } from "#src/features/diagrams/service.js";
import { authorizeProject } from "#src/features/projects/service.js";
import { findExecution, insertExecution, listExecutionsFor, listScenariosFor, removeScenario, saveScenarioRow } from "./repository.js";

/** @typedef {import("#src/lib/auth.js").Actor} Actor */
/** @typedef {{ id: string, diagramId: string }} DiagramRef projeto e diagrama, como nas rotas */

const SCENARIOS_MAX = 30;

/** @param {Actor} actor @param {DiagramRef} ref @param {import("#src/domain/projects/permissions.js").Action} action */
async function open(actor, ref, action) {
  await authorizeProject(actor, ref.id, action);
  const diagram = await getDiagram(actor, ref);
  return { diagram, scope: { projectId: ref.id, diagramId: diagram.id, userId: actor.userId } };
}

/** Simula o fluxo guardado e registra a execução. @param {Actor} actor @param {DiagramRef} ref @param {unknown} input */
export async function simulate(actor, ref, input) {
  const { diagram, scope } = await open(actor, ref, "simulation.run");
  return execute(scope, diagram, runSchema.parse(input));
}

/**
 * O mesmo, com os valores escritos como texto: o tipo vem do que o início declara.
 * @param {Actor} actor @param {DiagramRef} ref @param {{ inputs: { name: string, value: string }[], failures: string[] }} written
 */
export async function simulateWritten(actor, ref, { inputs, failures }) {
  const { diagram, scope } = await open(actor, ref, "simulation.run");
  const types = new Map(startInputs(diagram.content).map(({ name, type }) => [name, type]));
  const values = inputs.map(({ name, value }) => {
    const type = types.get(name);
    const read = type ? readValue(type, value, plainNumbers) : /** @type {const} */ ({ code: "UNKNOWN_INPUT" });
    if ("value" in read) return [name, read.value];
    throw new DomainError("INVALID_INPUT", { entrada: name, motivo: read.code, entradas_do_inicio: Object.fromEntries(types) });
  });
  return execute(scope, diagram, runSchema.parse({ inputs: Object.fromEntries(values), failures }));
}

/** @param {import("./repository.js").Scope} scope @param {Awaited<ReturnType<typeof getDiagram>>} diagram @param {import("#src/domain/simulation/schema.js").RunInput} run */
async function execute(scope, { content: flow, revision }, { inputs, failures, scenario }) {
  const result = runFlow(flow, { inputs, failures });
  const row = await insertExecution(scope, { scenario, revision, engineVersion: ENGINE_VERSION, flow, failures, result });
  return { ...row, flow, failures, result };
}

/** Histórico e cenários do diagrama. @param {Actor} actor @param {DiagramRef} ref */
export async function listSimulations(actor, ref) {
  const { scope } = await open(actor, ref, "project.view");
  const [executions, scenarios] = await Promise.all([listExecutionsFor(scope), listScenariosFor(scope)]);
  return { executions, scenarios };
}

/** Sem `executionId`, a mais recente. @param {Actor} actor @param {DiagramRef & { executionId?: string }} ref */
export async function getExecution(actor, ref) {
  const { scope } = await open(actor, ref, "project.view");
  const valid = ref.executionId === undefined || z.uuid().safeParse(ref.executionId).success;
  const execution = valid ? await findExecution(scope, ref.executionId) : null;
  if (!execution) throw new DomainError("SIMULATION_NOT_FOUND");
  return execution;
}

/** @param {Actor} actor @param {DiagramRef} ref @param {unknown} input */
export async function saveScenario(actor, ref, input) {
  const { scope } = await open(actor, ref, "diagram.edit");
  const scenario = scenarioSchema.parse(input);
  const others = (await listScenariosFor(scope)).filter(({ name }) => name !== scenario.name);
  if (others.length >= SCENARIOS_MAX) throw new DomainError("SCENARIOS_FULL");
  return saveScenarioRow(scope, scenario);
}

/** @param {Actor} actor @param {DiagramRef & { scenarioId: string }} ref */
export async function deleteScenario(actor, ref) {
  const { scope } = await open(actor, ref, "diagram.edit");
  const valid = z.uuid().safeParse(ref.scenarioId).success;
  if (!valid || !(await removeScenario(scope, ref.scenarioId))) throw new DomainError("SCENARIO_NOT_FOUND");
}

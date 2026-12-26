import { db } from "#src/lib/db.js";

/** Toda consulta exige o projeto e quem pede, mesmo depois da autorização. */

/** @typedef {{ projectId: string, diagramId: string, userId: string }} Scope */
/** @typedef {import("#src/domain/diagrams/schema.js").Diagram} Diagram */
/** @typedef {import("#src/domain/simulation/engine.js").SimulationResult} SimulationResult */
/** @typedef {import("#src/domain/simulation/schema.js").Value} Value */

/** Cada execução guarda uma cópia do fluxo, então as antigas saem. */
const EXECUTIONS_KEPT = 50;

/** @param {Scope} scope */
const inDiagram = ({ projectId, diagramId, userId }) => ({ projectId, diagramId, project: { members: { some: { userId } } } });

const summaryFields = /** @type {const} */ ({
  id: true,
  scenario: true,
  outcome: true,
  createdAt: true,
  author: { select: { name: true } },
});
const scenarioFields = /** @type {const} */ ({ id: true, name: true, inputs: true, failures: true });

/**
 * @param {Scope} scope
 * @param {{ scenario: string | null, revision: number, engineVersion: number, flow: Diagram, failures: string[], result: SimulationResult }} data
 */
export const insertExecution = ({ projectId, diagramId, userId }, data) =>
  db().$transaction(async (tx) => {
    const row = await tx.simulationExecution.create({
      data: { ...data, outcome: data.result.outcome, projectId, diagramId, authorId: userId },
      select: summaryFields,
    });
    const old = await tx.simulationExecution.findMany({
      where: { diagramId },
      orderBy: { createdAt: "desc" },
      skip: EXECUTIONS_KEPT,
      select: { id: true },
    });
    if (old.length) await tx.simulationExecution.deleteMany({ where: { id: { in: old.map(({ id }) => id) } } });
    return row;
  });

/** @param {Scope} scope */
export const listExecutionsFor = (scope) =>
  db().simulationExecution.findMany({ where: inDiagram(scope), select: summaryFields, orderBy: { createdAt: "desc" }, take: EXECUTIONS_KEPT });

/** Sem `id`, a mais recente. @param {Scope} scope @param {string} [id] */
export async function findExecution(scope, id) {
  const row = await db().simulationExecution.findFirst({
    where: { ...inDiagram(scope), ...(id && { id }) },
    select: { ...summaryFields, flow: true, failures: true, result: true },
    orderBy: { createdAt: "desc" },
  });
  return (
    row && {
      ...row,
      flow: /** @type {Diagram} */ (/** @type {unknown} */ (row.flow)),
      failures: /** @type {string[]} */ (row.failures),
      result: /** @type {SimulationResult} */ (/** @type {unknown} */ (row.result)),
    }
  );
}

/** @template {{ inputs: unknown, failures: unknown }} R @param {R} row */
const scenarioOf = (row) => ({
  ...row,
  inputs: /** @type {Record<string, Value>} */ (row.inputs),
  failures: /** @type {string[]} */ (row.failures),
});

/** @param {Scope} scope */
export const listScenariosFor = async (scope) =>
  (await db().simulation.findMany({ where: inDiagram(scope), select: scenarioFields, orderBy: { name: "asc" } })).map(scenarioOf);

/** O mesmo nome substitui o cenário. @param {Scope} scope @param {{ name: string, inputs: Record<string, Value>, failures: string[] }} data */
export const saveScenarioRow = async ({ projectId, diagramId, userId }, data) =>
  scenarioOf(
    await db().simulation.upsert({
      where: { diagramId_name: { diagramId, name: data.name } },
      create: { ...data, projectId, diagramId, authorId: userId },
      update: data,
      select: scenarioFields,
    }),
  );

/** @param {Scope} scope @param {string} id */
export const removeScenario = async (scope, id) => (await db().simulation.deleteMany({ where: { id, ...inDiagram(scope) } })).count > 0;

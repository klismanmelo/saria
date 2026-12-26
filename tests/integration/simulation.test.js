import { randomUUID } from "node:crypto";
import { beforeEach, expect, test } from "vitest";
import * as diagrams from "#src/app/api/projects/[id]/diagrams/route.js";
import * as diagram from "#src/app/api/projects/[id]/diagrams/[diagramId]/route.js";
import * as scenarios from "#src/app/api/projects/[id]/diagrams/[diagramId]/scenarios/route.js";
import * as scenario from "#src/app/api/projects/[id]/diagrams/[diagramId]/scenarios/[scenarioId]/route.js";
import * as simulations from "#src/app/api/projects/[id]/diagrams/[diagramId]/simulations/route.js";
import * as simulation from "#src/app/api/projects/[id]/diagrams/[diagramId]/simulations/[executionId]/route.js";
import * as projects from "#src/app/api/projects/route.js";
import { db } from "#src/lib/db.js";
import { request, resetDatabase, signedInUser } from "./helpers.js";

/** @typedef {Awaited<ReturnType<typeof signedInUser>>} User */
/** @type {User} */ let ana;
/** @type {User} */ let bia;
/** @type {{ id: string, diagramId: string }} */ let ref;

/** @param {Record<string, any>} route @param {string} method @param {User} user @param {unknown} [body] @param {Record<string, string>} [params] @returns {Promise<Response>} */
const call = (route, method, user, body, params = ref) =>
  route[method](request("/api", { method, cookie: user.cookie, body }), { params: Promise.resolve(params) });

/** @param {string} id @param {string} kind @param {unknown} [behavior] */
const node = (id, kind, behavior) => ({
  id, kind: `flow.${kind}`, label: id, position: { x: 0, y: 0 }, size: { width: 100, height: 50 }, ...(behavior ? { behavior } : {}),
});
const limit = { match: "all", conditions: [{ field: "valor", op: "gt", value: { value: 1000 }, upTo: null }] };
const content = {
  schemaVersion: 1,
  type: "flowchart",
  nodes: [
    node("inicio", "start", { inputs: [{ name: "valor", type: "number", required: true }], validations: [], transforms: [] }),
    node("alto", "decision"),
    node("gerente", "end"),
    node("aprovado", "end"),
  ],
  edges: [
    { id: "a", source: "inicio", target: "alto" },
    { id: "b", source: "alto", target: "gerente", behavior: { on: "success", order: 0, when: limit } },
    { id: "c", source: "alto", target: "aprovado" },
  ],
};
const run = (/** @type {unknown} */ body, user = ana) => call(simulations, "POST", user, body);
const list = async (user = ana) => (await call(simulations, "GET", user)).json();

/** @param {User} user @param {"VIEWER" | "EDITOR"} role */
const invite = (user, role) => db().projectMember.create({ data: { projectId: ref.id, userId: user.id, role } });

beforeEach(async () => {
  await resetDatabase();
  [ana, bia] = [await signedInUser("Ana"), await signedInUser("Bia")];
  const { project } = await (await call(projects, "POST", ana, { name: "Loja" }, {})).json();
  const created = await call(diagrams, "POST", ana, { name: "Aprovação", type: "flowchart", content }, { id: project.id });
  expect(created.status).toBe(201);
  ref = { id: project.id, diagramId: (await created.json()).diagram.id };
});

test("simula, guarda e mostra o mesmo resultado ao reabrir", async () => {
  const response = await run({ inputs: { valor: 1500 }, scenario: "Alto" });
  expect(response.status).toBe(201);
  const { execution } = await response.json();
  expect(execution).toMatchObject({ outcome: "COMPLETED", scenario: "Alto", author: { name: "Ana" } });
  expect(execution.result.steps.map((/** @type {any} */ step) => step.nodeId)).toEqual(["inicio", "alto", "gerente"]);
  const reopened = await (await call(simulation, "GET", ana, undefined, { ...ref, executionId: execution.id })).json();
  expect(reopened.execution).toEqual(execution);
  expect((await list()).executions).toMatchObject([{ id: execution.id, outcome: "COMPLETED", scenario: "Alto" }]);
});

test("mudar o fluxo não altera resultados antigos", async () => {
  const { execution } = await (await run({ inputs: { valor: 1500 } })).json();
  const saved = await call(diagram, "POST", ana, { revision: 1, saveId: randomUUID(), operations: [{ op: "edge.update", id: "b", patch: { behavior: null } }, { op: "edge.remove", id: "c" }] });
  expect(saved.status).toBe(200);
  const old = await (await call(simulation, "GET", ana, undefined, { ...ref, executionId: execution.id })).json();
  expect(old.execution.flow.edges).toHaveLength(3);
  const { execution: now } = await (await run({ inputs: { valor: 1 } })).json();
  expect(now.result.steps.at(-1).nodeId).toBe("gerente");
});

test("recusa um fluxo com problemas, valores inválidos e regras fora da lista", async () => {
  expect((await run({ inputs: { valor: { $gt: 1 } } })).status).toBe(400);
  expect((await run({ inputs: { "a b": 1 } })).status).toBe(400);
  const save = (/** @type {any} */ op) =>
    call(diagram, "POST", ana, { revision: 1, saveId: randomUUID(), operations: [{ op: "edge.update", id: "b", patch: { behavior: { on: "success", order: 0, when: { match: "all", conditions: [{ ...limit.conditions[0], op }] } } } }] });
  expect((await save("eval")).status).toBe(400);
  expect((await save("between")).status).toBe(400);
  await call(diagram, "POST", ana, { revision: 1, saveId: randomUUID(), operations: [{ op: "node.remove", id: "inicio" }] });
  const blocked = await run({ inputs: {} });
  expect(blocked.status).toBe(422);
  expect((await blocked.json()).error.code).toBe("SIMULATION_NOT_READY");
  expect((await list()).executions).toEqual([]);
});

test("guarda as 50 execuções mais recentes", async () => {
  const { execution } = await (await run({ inputs: { valor: 1 } })).json();
  const row = await db().simulationExecution.findUniqueOrThrow({ where: { id: execution.id } });
  const { id: _, createdAt: __, ...copy } = row;
  await db().simulationExecution.createMany({
    data: Array.from({ length: 50 }, (_, i) => /** @type {any} */ ({ ...copy, createdAt: new Date(Date.now() - 1000 * (i + 1)) })),
  });
  const { execution: newest } = await (await run({ inputs: { valor: 2 } })).json();
  const { executions } = await list();
  expect(executions).toHaveLength(50);
  expect(executions[0].id).toBe(newest.id);
  expect(await db().simulationExecution.count()).toBe(50);
});

test("cenários: salvar com o mesmo nome substitui, e excluir remove", async () => {
  const save = (/** @type {number} */ valor) => call(scenarios, "POST", ana, { name: " Pedido  alto ", inputs: { valor }, failures: ["alto"] });
  await save(1);
  const { scenario: saved } = await (await save(5000)).json();
  expect(saved).toMatchObject({ name: "Pedido alto", inputs: { valor: 5000 }, failures: ["alto"] });
  expect((await list()).scenarios).toEqual([saved]);
  expect((await call(scenario, "DELETE", ana, undefined, { ...ref, scenarioId: saved.id })).status).toBe(204);
  expect((await call(scenario, "DELETE", ana, undefined, { ...ref, scenarioId: saved.id })).status).toBe(404);
});

test("quem não participa recebe 404, e quem só lê simula mas não salva cenários", async () => {
  const { execution } = await (await run({ inputs: { valor: 1 } })).json();
  const executionRef = { ...ref, executionId: execution.id };
  expect((await run({ inputs: { valor: 1 } }, bia)).status).toBe(404);
  expect((await call(simulations, "GET", bia)).status).toBe(404);
  expect((await call(simulation, "GET", bia, undefined, executionRef)).status).toBe(404);
  expect((await call(scenarios, "POST", bia, { name: "x", inputs: {} })).status).toBe(404);
  await invite(bia, "VIEWER");
  expect((await run({ inputs: { valor: 1 } }, bia)).status).toBe(201);
  expect((await call(simulation, "GET", bia, undefined, executionRef)).status).toBe(200);
  expect((await call(scenarios, "POST", bia, { name: "x", inputs: {} })).status).toBe(403);

  // A execução de um diagrama não abre pelo endereço de outro.
  const other = await (await call(diagrams, "POST", ana, { name: "Outro", type: "flowchart" }, { id: ref.id })).json();
  expect((await call(simulation, "GET", ana, undefined, { ...executionRef, diagramId: other.diagram.id })).status).toBe(404);
});

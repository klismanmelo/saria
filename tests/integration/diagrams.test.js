import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import * as collection from "#src/app/api/projects/[id]/diagrams/route.js";
import * as item from "#src/app/api/projects/[id]/diagrams/[diagramId]/route.js";
import * as versionList from "#src/app/api/projects/[id]/diagrams/[diagramId]/versions/route.js";
import * as versionItem from "#src/app/api/projects/[id]/diagrams/[diagramId]/versions/[versionId]/route.js";
import * as projects from "#src/app/api/projects/route.js";
import { db } from "#src/lib/db.js";
import { request, resetDatabase, signedInUser } from "./helpers.js";

/** @typedef {Awaited<ReturnType<typeof signedInUser>>} User */
/** @type {User} */ let ana;
/** @type {User} */ let bia;
/** @type {string} */ let projectId;
/** @type {string} */ let diagramId;

/** @param {Record<string, any>} route @param {string} method @param {Record<string, string>} params @param {string} [cookie] @param {unknown} [body] @returns {Promise<Response>} */
const call = (route, method, params, cookie, body) =>
  route[method](request("/api", { method, cookie, body }), { params: Promise.resolve(params) });

/** @param {string} id */
const add = (id, x = 0) => ({
  op: "node.add",
  node: { id, kind: "flow.task", label: id, position: { x, y: 0 }, size: { width: 100, height: 50 } },
});
/** @param {number} revision @param {unknown[]} operations @param {string} [saveId] */
const save = (revision, operations, saveId = randomUUID(), cookie = ana.cookie) =>
  call(item, "POST", { id: projectId, diagramId }, cookie, { revision, saveId, operations });
const read = async () =>
  (await (await call(item, "GET", { id: projectId, diagramId }, ana.cookie)).json()).diagram;

/** @param {User} user */
async function newProject(user) {
  const response = await call(projects, "POST", {}, user.cookie, { name: "Loja" });
  return (await response.json()).project.id;
}

beforeEach(async () => {
  await resetDatabase();
  ana = await signedInUser("Ana");
  bia = await signedInUser("Bia");
  projectId = await newProject(ana);
  const created = await call(collection, "POST", { id: projectId }, ana.cookie, { name: " Pedido ", type: "flowchart" });
  expect(created.status).toBe(201);
  diagramId = (await created.json()).diagram.id;
});

test("cria, lista, renomeia e exclui", async () => {
  const listed = await call(collection, "GET", { id: projectId }, ana.cookie);
  expect((await listed.json()).diagrams).toMatchObject([{ id: diagramId, name: "Pedido", type: "flowchart", revision: 1 }]);
  const renamed = await call(item, "PATCH", { id: projectId, diagramId }, ana.cookie, { name: "Compra" });
  expect((await renamed.json()).diagram.name).toBe("Compra");
  expect((await call(item, "DELETE", { id: projectId, diagramId }, ana.cookie)).status).toBe(204);
  expect((await call(item, "GET", { id: projectId, diagramId }, ana.cookie)).status).toBe(404);
  const events = await db().activityEvent.findMany({ where: { projectId } });
  expect(events.map(({ type }) => type).sort()).toEqual(["diagram.created", "diagram.deleted", "diagram.renamed", "project.created"]);
});

test("grava operações e devolve o mesmo conteúdo ao abrir", async () => {
  const response = await save(1, [add("a"), add("b", 200), { op: "edge.add", edge: { id: "e", source: "a", target: "b" } }]);
  expect(await response.json()).toEqual({ revision: 2 });
  const { content, revision } = await read();
  expect(revision).toBe(2);
  expect(content.nodes.map((/** @type {any} */ node) => node.id)).toEqual(["a", "b"]);
  expect(content.edges).toMatchObject([{ source: "a", target: "b" }]);
});

test("recusa gravação sobre uma revisão antiga", async () => {
  await save(1, [add("a")]);
  expect((await save(1, [add("b")])).status).toBe(409);
  expect((await read()).content.nodes).toHaveLength(1);
});

test("duas gravações ao mesmo tempo: só uma vale", async () => {
  const statuses = await Promise.all([save(1, [add("a")]), save(1, [add("b")])].map(async (r) => (await r).status));
  expect(statuses.sort()).toEqual([200, 409]);
  expect(await read()).toMatchObject({ revision: 2, content: { nodes: [{}] } });
});

test("repetir a mesma gravação não aplica duas vezes", async () => {
  const saveId = randomUUID();
  await save(1, [add("a")], saveId);
  const again = await save(1, [add("a")], saveId);
  expect(await again.json()).toEqual({ revision: 2 });
  expect((await read()).content.nodes).toHaveLength(1);
});

test("recusa operações inválidas sem gravar", async () => {
  expect((await save(1, [add("a"), { op: "node.remove", id: "z" }])).status).toBe(422);
  expect((await save(1, [{ op: "sql", query: "drop" }])).status).toBe(400);
  expect((await save(1, [])).status).toBe(400);
  expect(await read()).toMatchObject({ revision: 1, content: { nodes: [] } });
});

test("recusa um pedido grande demais", async () => {
  expect((await save(1, [add("a"), "x".repeat(5 * 1024 * 1024)])).status).toBe(413);
});

test("duplicar valida o conteúdo recebido", async () => {
  await save(1, [add("a")]);
  const { content } = await read();
  const copy = (/** @type {unknown} */ body) => call(collection, "POST", { id: projectId }, ana.cookie, body);
  expect((await copy({ name: "Cópia", type: "flowchart", content })).status).toBe(201);
  expect((await copy({ name: "Cópia", type: "mindmap", content })).status).toBe(400);
  const broken = { ...content, edges: [{ id: "e", source: "a", target: "z" }] };
  expect((await copy({ name: "Cópia", type: "flowchart", content: broken })).status).toBe(422);
});

describe("versões", () => {
  const params = () => ({ id: projectId, diagramId });
  const versions = async () => (await (await call(versionList, "GET", params(), ana.cookie)).json()).versions;

  test("salva, mostra e restaura, guardando o estado anterior", async () => {
    await save(1, [add("a")]);
    const created = await call(versionList, "POST", params(), ana.cookie, { name: "Antes da revisão" });
    const { version } = await created.json();
    await save(2, [{ op: "node.remove", id: "a" }, add("b")]);
    const ref = { ...params(), versionId: version.id };
    const shown = await (await call(versionItem, "GET", ref, ana.cookie)).json();
    expect(shown.version.content.nodes[0].id).toBe("a");

    expect((await call(versionItem, "POST", ref, ana.cookie, { revision: 2 })).status).toBe(409);
    expect((await call(versionItem, "POST", ref, ana.cookie, { revision: 3 })).status).toBe(204);
    expect(await read()).toMatchObject({ revision: 4, content: { nodes: [{ id: "a" }] } });
    expect(await versions()).toMatchObject([{ reason: "RESTORE", revision: 3 }, { reason: "MANUAL", name: "Antes da revisão", author: { name: "Ana" } }]);
  });

  test("cria versão automática com intervalo", async () => {
    await save(1, [add("a")]);
    await save(2, [add("b")]);
    expect(await versions()).toEqual([]);
    await db().diagram.update({ where: { id: diagramId }, data: { createdAt: new Date(Date.now() - 11 * 60_000) } });
    await save(3, [add("c")]);
    await save(4, [add("d")]);
    expect(await versions()).toMatchObject([{ reason: "AUTO", revision: 3 }]);
  });
});

describe("acesso", () => {
  /** @returns {Promise<[string, Record<string, any>, string, Record<string, string>, unknown][]>} */
  async function everyRoute() {
    const created = await call(versionList, "POST", { id: projectId, diagramId }, ana.cookie, { name: "v" });
    const versionId = (await created.json()).version.id;
    const ref = { id: projectId, diagramId };
    return [
      ["listar", collection, "GET", ref, undefined],
      ["criar", collection, "POST", ref, { name: "X", type: "flowchart" }],
      ["abrir", item, "GET", ref, undefined],
      ["renomear", item, "PATCH", ref, { name: "X" }],
      ["gravar", item, "POST", ref, { revision: 1, saveId: randomUUID(), operations: [add("a")] }],
      ["excluir", item, "DELETE", ref, undefined],
      ["listar versões", versionList, "GET", ref, undefined],
      ["criar versão", versionList, "POST", ref, { name: "X" }],
      ["abrir versão", versionItem, "GET", { ...ref, versionId }, undefined],
      ["restaurar versão", versionItem, "POST", { ...ref, versionId }, { revision: 1 }],
    ];
  }
  const unchanged = async () => expect(await read()).toMatchObject({ name: "Pedido", revision: 1 });

  test("nenhuma rota responde a quem não participa, nem pelo próprio projeto", async () => {
    const own = await newProject(bia);
    for (const [name, route, method, params, body] of await everyRoute()) {
      expect((await call(route, method, params, bia.cookie, body)).status, name).toBe(404);
      expect((await call(route, method, params, undefined, body)).status, name).toBe(401);
      if (route !== collection) {
        expect((await call(route, method, { ...params, id: own }, bia.cookie, body)).status, `${name} por outro projeto`).toBe(404);
      }
    }
    await unchanged();
  });

  test("leitor abre, mas não altera", async () => {
    await db().projectMember.create({ data: { projectId, userId: bia.id, role: "VIEWER" } });
    for (const [name, route, method, params, body] of await everyRoute()) {
      expect((await call(route, method, params, bia.cookie, body)).status, name).toBe(method === "GET" ? 200 : 403);
    }
    await unchanged();
  });
});

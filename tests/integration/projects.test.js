import { beforeEach, describe, expect, test } from "vitest";
import * as collection from "#src/app/api/projects/route.js";
import * as item from "#src/app/api/projects/[id]/route.js";
import { db } from "#src/lib/db.js";
import { request, resetDatabase, signedInUser } from "./helpers.js";

/** @typedef {Awaited<ReturnType<typeof signedInUser>>} User */

/** @type {User} */ let ana;
/** @type {User} */ let bia;

beforeEach(async () => {
  await resetDatabase();
  ana = await signedInUser("Ana");
  bia = await signedInUser("Bia");
});

const noParams = { params: Promise.resolve({}) };
/** @param {string} [cookie] */
const list = (cookie) => collection.GET(request("/api/projects", { cookie }), noParams);
/** @param {unknown} body @param {string} [cookie] @param {string} [origin] */
const create = (body, cookie, origin) =>
  collection.POST(request("/api/projects", { method: "POST", body, cookie, origin }), noParams);
/** @param {"GET" | "PATCH" | "DELETE"} method @param {string} id @param {string} [cookie] @param {unknown} [body] */
const call = (method, id, cookie, body) =>
  item[method](request(`/api/projects/${id}`, { method, cookie, body }), { params: Promise.resolve({ id }) });

/** @param {User} user @param {string} [name] @returns {Promise<string>} */
async function newProject(user, name = "Loja") {
  const response = await create({ name, description: "Vendas" }, user.cookie);
  expect(response.status).toBe(201);
  return (await response.json()).project.id;
}

test("cria, lista, altera, arquiva, restaura e exclui", async () => {
  const id = await newProject(ana, "  Loja   nova ");
  expect((await (await list(ana.cookie)).json()).projects).toMatchObject([{ id, name: "Loja nova", role: "OWNER" }]);

  const renamed = await call("PATCH", id, ana.cookie, { name: "Loja 2", description: "" });
  expect((await renamed.json()).project).toMatchObject({ name: "Loja 2", description: "" });
  const archived = await call("PATCH", id, ana.cookie, { archived: true });
  expect((await archived.json()).project.archivedAt).not.toBeNull();
  const restored = await call("PATCH", id, ana.cookie, { archived: false });
  expect((await restored.json()).project.archivedAt).toBeNull();

  const events = await db().activityEvent.findMany({ where: { projectId: id }, orderBy: { id: "asc" } });
  expect(events.map((event) => event.type).sort()).toEqual([
    "project.archived", "project.created", "project.described", "project.renamed", "project.restored",
  ]);

  expect((await call("DELETE", id, ana.cookie, { confirmName: "loja" })).status).toBe(422);
  expect((await call("DELETE", id, ana.cookie, { confirmName: "Loja 2" })).status).toBe(204);
  expect((await call("GET", id, ana.cookie)).status).toBe(404);
});

test("valida a entrada", async () => {
  expect((await create({ name: "   " }, ana.cookie)).status).toBe(400);
  expect((await create({ name: "x".repeat(81) }, ana.cookie)).status).toBe(400);
  expect((await create({ name: "Ok", role: "OWNER" }, ana.cookie)).status).toBe(400);
  const id = await newProject(ana);
  expect((await call("PATCH", id, ana.cookie, {})).status).toBe(400);
  expect((await call("GET", "nao-e-uuid", ana.cookie)).status).toBe(404);
});

describe("acesso", () => {
  const bodies = { GET: undefined, PATCH: { name: "Invadido" }, DELETE: { confirmName: "Loja" } };
  const methods = /** @type {const} */ (["GET", "PATCH", "DELETE"]);

  test.each(methods)("%s em projeto alheio responde 404 e não altera nada", async (method) => {
    const id = await newProject(ana);
    expect((await call(method, id, bia.cookie, bodies[method])).status).toBe(404);
    expect(await db().project.findUnique({ where: { id } })).toMatchObject({ name: "Loja" });
  });

  test.each(methods)("%s sem sessão responde 401", async (method) => {
    const id = await newProject(ana);
    expect((await call(method, id, undefined, bodies[method])).status).toBe(401);
  });

  test("listar e criar sem sessão responde 401", async () => {
    expect((await list()).status).toBe(401);
    expect((await create({ name: "Loja" })).status).toBe(401);
  });

  test("a lista só traz projetos de quem pede", async () => {
    await newProject(ana);
    expect((await (await list(bia.cookie)).json()).projects).toEqual([]);
  });

  test("editor vê, mas não altera nem exclui o projeto", async () => {
    const id = await newProject(ana);
    await db().projectMember.create({ data: { projectId: id, userId: bia.id, role: "EDITOR" } });
    expect((await call("GET", id, bia.cookie)).status).toBe(200);
    expect((await call("PATCH", id, bia.cookie, bodies.PATCH)).status).toBe(403);
    expect((await call("DELETE", id, bia.cookie, bodies.DELETE)).status).toBe(403);
  });

  test("recusa escrita vinda de outro site", async () => {
    expect((await create({ name: "Loja" }, ana.cookie, "https://outro.exemplo")).status).toBe(403);
  });
});

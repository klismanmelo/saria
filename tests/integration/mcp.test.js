import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import * as keyItem from "#src/app/api/access-keys/[keyId]/route.js";
import * as keys from "#src/app/api/access-keys/route.js";
import * as mcp from "#src/app/api/mcp/route.js";
import * as diagramItem from "#src/app/api/projects/[id]/diagrams/[diagramId]/route.js";
import * as suggestions from "#src/app/api/projects/[id]/suggestions/[suggestionId]/route.js";
import * as projects from "#src/app/api/projects/route.js";
import { listProposals } from "#src/features/diagrams/service.js";
import { db } from "#src/lib/db.js";
import { APP_URL, request, resetDatabase, signedInUser } from "./helpers.js";

/** @typedef {Awaited<ReturnType<typeof signedInUser>>} User */
/** @type {User} */ let ana;
/** @type {User} */ let bia;
/** @type {string} */ let anaKey;
/** @type {string} */ let projectId;

/** @param {Record<string, any>} route @param {string} method @param {Record<string, string>} params @param {User} user @param {unknown} [body] @returns {Promise<Response>} */
const call = (route, method, params, user, body) =>
  route[method](request("/api", { method, cookie: user.cookie, body }), { params: Promise.resolve(params) });

/** @param {User} user @returns {Promise<{ id: string, key: string }>} */
const newKey = async (user) => (await call(keys, "POST", {}, user, { name: "Mac" })).json();

/** @param {string} key @param {unknown} body */
const post = (key, body) =>
  mcp.POST(
    new Request(`${APP_URL}/api/mcp`, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify(body),
    }),
  );

/** @param {string} name @param {object} [input] @param {string} [key] @returns {Promise<{ failed: boolean, text: string }>} */
async function use(name, input = {}, key = anaKey) {
  const response = await post(key, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: input } });
  expect(response.status).toBe(200);
  const { result } = await response.json();
  return { failed: result.isError ?? false, text: result.content[0].text };
}

/** @param {string} id @param {string} kind @param {string} label */
const node = (id, kind, label) => ({ id, kind, label, parent_id: "", props: [] });
const flow = () => ({
  project_id: projectId,
  name: "Cadastro",
  type: "flowchart",
  summary: "Fluxo de cadastro.",
  nodes: [node("a", "flow.start", "Início"), node("b", "flow.end", "Fim")],
  edges: [{ source: "a", target: "b", label: "", props: [] }],
});
/** @param {string} diagramId @param {object} changes */
const change = (diagramId, changes) => ({
  project_id: projectId,
  diagram_id: diagramId,
  summary: "Mudança.",
  ...{ add_nodes: [], update_nodes: [], remove_nodes: [], add_edges: [], update_edges: [], remove_edges: [] },
  ...changes,
});
/** @param {string} suggestionId @param {string} decision @param {User} [user] */
const decide = (suggestionId, decision, user = ana) =>
  call(suggestions, "POST", { id: projectId, suggestionId }, user, { decision });
/** @param {User} user @param {"EDITOR" | "VIEWER"} role */
const enroll = (user, role) => db().projectMember.create({ data: { projectId, userId: user.id, role } });

beforeEach(async () => {
  await resetDatabase();
  ana = await signedInUser("Ana");
  bia = await signedInUser("Bia");
  projectId = (await (await call(projects, "POST", {}, ana, { name: "Loja", description: "Vender online." })).json()).project.id;
  anaKey = (await newKey(ana)).key;
});

describe("chave de acesso", () => {
  test("guarda só o hash e registra o último uso", async () => {
    const saved = await db().accessKey.findFirstOrThrow({ where: { userId: ana.id } });
    expect(JSON.stringify(saved)).not.toContain(anaKey);
    expect(saved.lastUsedAt).toBeNull();
    await use("list_projects");
    expect((await db().accessKey.findFirstOrThrow({ where: { userId: ana.id } })).lastUsedAt).toBeInstanceOf(Date);
  });

  test("sem chave, com chave errada ou só com a sessão, não entra", async () => {
    const body = { jsonrpc: "2.0", id: 1, method: "tools/list" };
    for (const key of ["", "saria_x", `saria_${"a".repeat(43)}`]) expect((await post(key, body)).status).toBe(401);
    expect((await mcp.POST(request("/api/mcp", { method: "POST", cookie: ana.cookie, body }))).status).toBe(401);
  });

  test("a chave não vale fora do MCP", async () => {
    const response = await projects.POST(
      new Request(`${APP_URL}/api/projects`, { method: "POST", headers: { authorization: `Bearer ${anaKey}` }, body: '{"name":"X"}' }),
      { params: Promise.resolve({}) },
    );
    expect(response.status).toBe(401);
  });

  test("revogar corta o acesso na hora, e só a própria pessoa revoga", async () => {
    const { id, key } = await newKey(ana);
    expect((await call(keyItem, "DELETE", { keyId: id }, bia)).status).toBe(404);
    expect((await use("list_projects", {}, key)).failed).toBe(false);
    expect((await call(keyItem, "DELETE", { keyId: id }, ana)).status).toBe(204);
    expect((await post(key, { jsonrpc: "2.0", id: 1, method: "tools/list" })).status).toBe(401);
    expect((await call(keyItem, "DELETE", { keyId: "x" }, ana)).status).toBe(404);
  });

  test("exige nome e limita a quantidade", async () => {
    expect((await call(keys, "POST", {}, ana, { name: " " })).status).toBe(400);
    for (let count = 1; count < 10; count += 1) await newKey(ana);
    expect((await call(keys, "POST", {}, ana, { name: "Mais uma" })).status).toBe(422);
  });
});

describe("ferramentas", () => {
  test("lê projeto e diagrama, e propõe sem alterar nada", async () => {
    expect(JSON.parse((await use("list_projects")).text)).toEqual([{ id: projectId, nome: "Loja", objetivo: "Vender online." }]);

    const sent = JSON.parse((await use("propose_new_diagram", flow())).text);
    expect(sent.revisar_em).toBe(`${APP_URL}/projetos/${projectId}/propostas/${sent.proposal_id}`);
    expect(await db().diagram.count()).toBe(0);
    expect(await listProposals({ userId: ana.id, name: "", email: "" }, projectId)).toMatchObject([
      { id: sent.proposal_id, name: "Cadastro", author: { name: "Ana" } },
    ]);

    const { diagramId } = await (await decide(sent.proposal_id, "accept")).json();
    expect(await listProposals({ userId: ana.id, name: "", email: "" }, projectId)).toEqual([]);
    expect((await use("read_project", { project_id: projectId })).text).toContain(diagramId);
    expect((await use("read_diagram", { project_id: projectId, diagram_id: diagramId })).text).toContain("Início");
    expect((await use("read_proposal", { project_id: projectId, proposal_id: sent.proposal_id })).text).toContain("Aceita inteira");
  });

  test("propõe mudança em um diagrama e acompanha a recusa", async () => {
    const created = JSON.parse((await use("propose_new_diagram", flow())).text);
    const { diagramId } = await (await decide(created.proposal_id, "accept")).json();
    const { diagram } = await (await call(diagramItem, "GET", { id: projectId, diagramId }, ana)).json();
    const start = diagram.content.nodes.find((/** @type {any} */ item) => item.kind === "flow.start").id;

    const sent = JSON.parse((await use("propose_diagram_changes", change(diagramId, { remove_nodes: [start] }))).text);
    expect(sent.revisar_em).toContain(`/diagramas/${diagramId}?proposta=${sent.proposal_id}`);
    await decide(sent.proposal_id, "reject");
    expect((await use("read_proposal", { project_id: projectId, proposal_id: sent.proposal_id })).text).toContain("Recusada");
    expect((await (await call(diagramItem, "GET", { id: projectId, diagramId }, ana)).json()).diagram.content.nodes).toHaveLength(2);
  });

  test("propõe regras, simula só depois de aceitas e lê o resultado", async () => {
    const created = JSON.parse((await use("propose_new_diagram", flow())).text);
    const { diagramId } = await (await decide(created.proposal_id, "accept")).json();
    const ref = { project_id: projectId, diagram_id: diagramId };
    const { nodes } = JSON.parse((await use("read_diagram", ref)).text);
    const start = nodes.find((/** @type {any} */ item) => item.kind === "flow.start").id;
    const none = { kind: "none", value: "" };
    const valor = { field: "valor", up_to: none };
    const rules = (/** @type {string} */ limit) => ({
      ...ref,
      summary: "Regras.",
      nodes: [{
        id: start,
        inputs: [{ name: "valor", type: "number", required: true }],
        validations: [{ match: "all", conditions: [{ ...valor, op: "gt", value: { kind: "number", value: limit } }], message: "Informe um valor." }],
        transforms: [],
      }],
      edges: [],
    });
    expect(await use("propose_simulation_rules", rules("dez"))).toMatchObject({ failed: true, text: expect.stringContaining("NUMBER") });

    const sent = JSON.parse((await use("propose_simulation_rules", rules("0"))).text);
    expect(sent.revisar_em).toContain(`?proposta=${sent.proposal_id}`);
    const run = (/** @type {string} */ value) => ({ ...ref, inputs: [{ name: "valor", value }], failures: [] });
    expect(await use("run_simulation", run("10"))).toMatchObject({ failed: true, text: expect.stringContaining("UNKNOWN_INPUT") });

    const { diagram } = await (await call(diagramItem, "GET", { id: projectId, diagramId }, ana)).json();
    const accepted = await call(suggestions, "POST", { id: projectId, suggestionId: sent.proposal_id }, ana, { decision: "accept", revision: diagram.revision });
    expect(accepted.status).toBe(200);
    expect(JSON.parse((await use("read_diagram", ref)).text).nodes.find((/** @type {any} */ item) => item.id === start).rules).toEqual(
      (({ id: _, ...written }) => written)(rules("0").nodes[0]),
    );

    expect((await use("run_simulation", run("10"))).text).toContain("Terminou em Fim");
    const failed = await use("run_simulation", run("-1"));
    expect(failed).toMatchObject({ failed: false, text: expect.stringContaining("Informe um valor.") });
    expect(failed.text).toContain("?simulacao=");
    expect((await use("read_simulation", { ...ref, simulation_id: "" })).text).toBe(failed.text);
    expect(await use("read_simulation", { ...ref, simulation_id: "x" })).toMatchObject({ failed: true, text: expect.stringContaining("SIMULATION_NOT_FOUND") });
  });

  test("devolve o motivo quando a proposta é inválida", async () => {
    const wrong = await use("propose_new_diagram", { ...flow(), edges: [{ source: "a", target: "z", label: "", props: [] }] });
    expect(wrong).toMatchObject({ failed: true, text: expect.stringContaining("DIAGRAM_INVALID") });
    expect(await use("propose_new_diagram", { project_id: projectId })).toMatchObject({ failed: true, text: expect.stringContaining("formato inválido") });
    expect((await use("apagar_tudo")).failed).toBe(true);
    expect(await db().suggestion.count()).toBe(0);
  });

  test("usa as permissões da pessoa", async () => {
    const { key } = await newKey(bia);
    expect(JSON.parse((await use("list_projects", {}, key)).text)).toEqual([]);
    for (const id of [projectId, "não-é-id"]) {
      expect(await use("read_project", { project_id: id }, key)).toMatchObject({ failed: true, text: expect.stringContaining("PROJECT_NOT_FOUND") });
    }
    expect((await use("propose_new_diagram", flow(), key)).failed).toBe(true);

    await enroll(bia, "VIEWER");
    expect((await use("read_project", { project_id: projectId }, key)).failed).toBe(false);
    expect(await use("propose_new_diagram", flow(), key)).toMatchObject({ failed: true, text: expect.stringContaining("FORBIDDEN") });
    expect(await db().suggestion.count()).toBe(0);
  });
});

describe("app do Claude neste computador", () => {
  /** @type {import("node:http").Server} */ let server;
  /** @type {string} */ let url;
  beforeAll(async () => {
    // Entrega os pedidos do programa à rota de verdade.
    server = createServer(async (incoming, outgoing) => {
      const chunks = [];
      for await (const chunk of incoming) chunks.push(chunk);
      const headers = new Headers(/** @type {Record<string, string>} */ (incoming.headers));
      const response = await mcp.POST(new Request(`${APP_URL}/api/mcp`, { method: "POST", headers, body: Buffer.concat(chunks) }));
      outgoing.writeHead(response.status, { "content-type": "application/json" }).end(await response.text());
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(undefined)));
    url = `http://127.0.0.1:${/** @type {import("node:net").AddressInfo} */ (server.address()).port}`;
  });
  afterAll(() => new Promise((resolve) => server.close(resolve)));

  /** @param {string} folder @param {string} key @returns {Promise<{ code: number | null, output: string }>} */
  const install = (folder, key) =>
    new Promise((resolve) => {
      const child = spawn(process.execPath, ["scripts/install-claude.js"], { env: { ...process.env, APP_URL: url, CLAUDE_CONFIG_FOLDER: folder } });
      let output = "";
      child.stdout.on("data", (data) => (output += data));
      child.stderr.on("data", (data) => (output += data));
      child.on("close", (code) => resolve({ code, output }));
      child.stdin.end(`${key}\n`);
    });

  test("instala sem perder a configuração atual, e o Claude usa a SArIA", async () => {
    const folder = mkdtempSync(join(tmpdir(), "claude-"));
    const file = join(folder, "claude_desktop_config.json");
    const before = JSON.stringify({ tema: "escuro", mcpServers: { outro: { command: "x" } } });
    writeFileSync(file, before);

    const refused = await install(folder, "saria_errada");
    expect(refused.code).toBe(1);
    expect(readFileSync(file, "utf8")).toBe(before);

    const done = await install(folder, anaKey);
    expect(done.code, done.output).toBe(0);
    const config = JSON.parse(readFileSync(file, "utf8"));
    expect(config).toMatchObject({ tema: "escuro", mcpServers: { outro: { command: "x" } } });
    expect(readFileSync(`${file}.antes-da-saria`, "utf8")).toBe(before);

    // O app abre o programa a partir de outra pasta.
    const client = new Client({ name: "teste", version: "1.0.0" });
    await client.connect(new StdioClientTransport({ ...config.mcpServers.saria, cwd: "/" }));
    expect((await client.listTools()).tools).toHaveLength(11);
    expect(await client.callTool({ name: "list_projects", arguments: {} })).toMatchObject({ content: [{ text: expect.stringContaining("Loja") }] });
    expect(await client.callTool({ name: "propose_new_diagram", arguments: flow() })).toMatchObject({ content: [{ text: expect.stringContaining("/propostas/") }] });
    await db().accessKey.deleteMany();
    expect(await client.callTool({ name: "list_projects", arguments: {} })).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("recusou a chave") }] });
    await client.close();
  });

  test("não toca em um arquivo de configuração quebrado", async () => {
    const folder = mkdtempSync(join(tmpdir(), "claude-"));
    const file = join(folder, "claude_desktop_config.json");
    writeFileSync(file, "{ quebrado");
    expect((await install(folder, anaKey)).code).toBe(1);
    expect(readFileSync(file, "utf8")).toBe("{ quebrado");
  });
});

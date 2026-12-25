import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import * as keys from "#src/app/api/access-keys/route.js";
import * as mcp from "#src/app/api/mcp/route.js";
import * as chat from "#src/app/api/projects/[id]/chat/route.js";
import * as conversationItem from "#src/app/api/projects/[id]/conversations/[conversationId]/route.js";
import * as file from "#src/app/api/projects/[id]/documents/[documentId]/file/route.js";
import * as processing from "#src/app/api/projects/[id]/documents/[documentId]/process/route.js";
import * as item from "#src/app/api/projects/[id]/documents/[documentId]/route.js";
import * as documents from "#src/app/api/projects/[id]/documents/route.js";
import * as searching from "#src/app/api/projects/[id]/documents/search/route.js";
import * as projects from "#src/app/api/projects/route.js";
import { DOCUMENT_BYTES_MAX } from "#src/domain/documents/document.js";
import { getDocument } from "#src/features/documents/service.js";
import { db } from "#src/lib/db.js";
import { startFakeAnthropic } from "../support/fake-anthropic.js";
import { makePdf } from "../support/pdf.js";
import { APP_URL, request, resetDatabase, signedInUser } from "./helpers.js";

/** Tarefas que rodariam depois da resposta. @type {Promise<unknown>[]} */
const jobs = [];
vi.mock("next/server", () => ({
  after: (/** @type {Promise<unknown> | (() => Promise<unknown>)} */ task) => jobs.push(typeof task === "function" ? task() : task),
}));

/** @typedef {Awaited<ReturnType<typeof signedInUser>>} User */
/** @type {User} */ let ana;
/** @type {User} */ let bia;
/** @type {string} */ let projectId;

/** @param {Record<string, any>} route @param {string} method @param {Record<string, string>} params @param {User} user @param {unknown} [body] @returns {Promise<Response>} */
const call = (route, method, params, user, body) =>
  route[method](request("/api", { method, cookie: user.cookie, body }), { params: Promise.resolve({ id: projectId, ...params }) });

/** @param {string} fileName @param {string | Uint8Array<ArrayBuffer>} content @param {{ user?: User, name?: string, id?: string }} [options] */
async function send(fileName, content, { user = ana, name = fileName, id = projectId } = {}) {
  const form = new FormData();
  form.set("file", new File([content], fileName));
  form.set("name", name);
  form.set("description", "");
  const response = await documents.POST(
    new Request(`${APP_URL}/api`, { method: "POST", headers: { origin: APP_URL, cookie: user.cookie }, body: form }),
    { params: Promise.resolve({ id }) },
  );
  await Promise.all(jobs.splice(0));
  return response;
}
/** @param {Parameters<typeof send>} input @returns {Promise<string>} */
async function added(...input) {
  const response = await send(...input);
  expect(response.status).toBe(201);
  return (await response.json()).document.id;
}
const list = async (user = ana) => (await (await call(documents, "GET", {}, user)).json()).documents;
/** @param {string} query @param {User} [user] @returns {Promise<any[]>} */
async function search(query, user = ana) {
  const url = `/api?q=${encodeURIComponent(query)}`;
  const response = await searching.GET(request(url, { cookie: user.cookie }), { params: Promise.resolve({ id: projectId }) });
  expect(response.status).toBe(200);
  return (await response.json()).results;
}
const pdf = () =>
  makePdf([
    ["Política de pagamento", "Aceitamos Pix e cartão de crédito."],
    ["Estorno", "O estorno de um pagamento com cartão acontece em até 7 dias úteis."],
  ]);

beforeEach(async () => {
  await resetDatabase();
  ana = await signedInUser("Ana");
  bia = await signedInUser("Bia");
  projectId = "";
  projectId = (await (await call(projects, "POST", {}, ana, { name: "Loja" })).json()).project.id;
});

describe("envio e processamento", () => {
  test("extrai o texto de cada tipo, com página ou seção", async () => {
    const id = await added("politica.pdf", pdf(), { name: "Política" });
    await added("guia.md", "# Guia\n\n## Entrega\n\nPor transportadora.");
    // Arquivo antigo do Windows, fora do UTF-8.
    const legacy = await added("notas.txt", Buffer.from("Reunião de março", "latin1"));
    expect((await list()).map((/** @type {any} */ document) => document.status)).toEqual(["READY", "READY", "READY"]);

    const actor = { userId: ana.id, name: "", email: "" };
    const { passages } = await getDocument(actor, { id: projectId, documentId: id });
    expect(passages.map(({ page }) => page)).toEqual([1, 2]);
    expect(passages[1].text).toContain("até 7 dias úteis");
    expect((await getDocument(actor, { id: projectId, documentId: legacy })).passages[0].text).toBe("Reunião de março");

    const original = await call(file, "GET", { documentId: id }, ana);
    expect(original.headers.get("content-disposition")).toMatch(/^attachment/);
    expect(Buffer.from(await original.arrayBuffer()).equals(pdf())).toBe(true);
  });

  test("diz por que não conseguiu ler", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await added("digitalizado.pdf", makePdf([[], []]));
    await added("quebrado.pdf", "%PDF-1.4 e mais nada");
    expect((await list()).map((/** @type {any} */ document) => document.failure)).toEqual(["UNREADABLE", "NO_TEXT"]);
  });

  test("recusa o que não é aceito", async () => {
    for (const [name, content, status] of /** @type {const} */ ([
      ["programa.exe", "MZ", 422],
      ["falso.pdf", "<html>", 422],
      ["vazio.txt", "", 422],
    ])) {
      expect((await send(name, content)).status, name).toBe(status);
    }
    expect((await send("grande.txt", "a".repeat(DOCUMENT_BYTES_MAX + 1))).status).toBe(413);
    expect((await send("a.txt", "texto", { name: " " })).status).toBe(400);
    expect(await list()).toEqual([]);
  });

  test("uma leitura interrompida pode ser repetida, e uma pronta não recomeça", async () => {
    const id = await added("a.txt", "Um texto qualquer.");
    await db().documentChunk.deleteMany();
    await db().projectDocument.update({ where: { id }, data: { status: "PROCESSING", startedAt: new Date(0) } });
    expect((await list())[0]).toMatchObject({ status: "FAILED", failure: "INTERRUPTED" });
    await call(processing, "POST", { documentId: id }, ana);
    await Promise.all(jobs.splice(0));
    expect((await list())[0].status).toBe("READY");
    await call(processing, "POST", { documentId: id }, ana);
    expect(jobs).toEqual([]);
    expect(await db().documentChunk.count()).toBe(1);
  });

  test("editar e excluir", async () => {
    const id = await added("a.txt", "Um texto qualquer.");
    expect((await call(item, "PATCH", { documentId: id }, ana, { name: "Ata", description: "De março" })).status).toBe(204);
    expect((await list())[0]).toMatchObject({ name: "Ata", description: "De março" });
    expect((await call(item, "DELETE", { documentId: id }, ana)).status).toBe(204);
    expect(await db().documentChunk.count() + (await db().documentFile.count())).toBe(0);
    expect((await call(item, "DELETE", { documentId: id }, ana)).status).toBe(404);
  });
});

describe("busca", () => {
  beforeEach(async () => {
    await added("politica.pdf", pdf(), { name: "Política" });
    await added("seguranca.md", "# Acesso\n\nA autenticação usa um provedor externo.\n\n# Sessão\n\nA sessão dura 30 minutos.");
  });

  test("entende perguntas, variações da palavra e falta de acento", async () => {
    expect((await search("Em quantos dias acontece o estorno do cartão?"))[0]).toMatchObject({ name: "Política", page: 2 });
    expect((await search("pagamentos"))[0].name).toBe("Política");
    for (const query of ["autenticação", "autenticacao", "AUTENTICAÇÃO"]) {
      expect((await search(query))[0], query).toMatchObject({ name: "seguranca.md", section: "Acesso" });
    }
    expect((await search("provedor"))[0].excerpt).toContain("\u0002provedor\u0003");
  });

  test("aceita qualquer texto como busca", async () => {
    for (const query of ["", "   ", "de para com", "' | & !:* <-> \\", "zzz"]) expect(await search(query)).toEqual([]);
  });
});

test("cada projeto só alcança os próprios documentos", async () => {
  const documentId = await added("a.txt", "Segredo da loja.");
  const outsider = [
    call(documents, "GET", {}, bia),
    call(file, "GET", { documentId }, bia),
    call(processing, "POST", { documentId }, bia),
    call(item, "PATCH", { documentId }, bia, { name: "x", description: "" }),
    call(item, "DELETE", { documentId }, bia),
    call(searching, "GET", {}, bia),
    send("b.txt", "texto", { user: bia }),
  ];
  expect((await Promise.all(outsider)).map(({ status }) => status)).toEqual(outsider.map(() => 404));

  // Membro de outro projeto não chega ao documento pelo próprio projeto.
  const own = (await (await call(projects, "POST", {}, bia, { name: "Outro" })).json()).project.id;
  expect((await call(file, "GET", { id: own, documentId }, bia)).status).toBe(404);

  await db().projectMember.create({ data: { projectId, userId: bia.id, role: "VIEWER" } });
  expect(await search("segredo", bia)).toHaveLength(1);
  expect((await call(item, "DELETE", { documentId }, bia)).status).toBe(403);
  expect((await send("b.txt", "texto", { user: bia })).status).toBe(403);
});

describe("consulta pela IA", () => {
  /** @type {import("../support/fake-anthropic.js").Script[]} */ let script = [];
  /** @type {Awaited<ReturnType<typeof startFakeAnthropic>>} */ let api;
  beforeAll(async () => {
    api = await startFakeAnthropic(() => script.shift() ?? { text: "Resposta." });
    process.env.ANTHROPIC_BASE_URL = api.url;
  });
  afterAll(() => api.close());

  /** @param {string} text */
  async function ask(text) {
    const response = await call(chat, "POST", {}, ana, { text });
    const events = (await response.text()).trim().split("\n").map((line) => JSON.parse(line));
    return { ...events.at(-1), conversationId: events[0].conversationId, activity: events.flatMap(({ type, value }) => (type === "activity" ? [value] : [])) };
  }

  test("o chat busca, cita e só confirma fontes que existem", async () => {
    const id = await added("politica.pdf", pdf(), { name: "Política" });
    const ref = `${id.slice(-8)}-2`;
    script = [
      { tools: [{ name: "search_documents", input: { query: "estorno cartão", document_id: "" } }] },
      { text: `Em até 7 dias úteis [[${ref}]]. Outra coisa [[00000000-9]].` },
    ];
    api.requests.length = 0;
    const answer = await ask("Qual o prazo de estorno?");
    expect(answer.activity).toContain("consulting");
    expect(answer.sources).toEqual([{ ref, documentId: id, position: 2, name: "Política", page: 2, section: null }]);
    // O modelo recebe o nome do documento antes, e o texto só quando pede.
    expect(JSON.stringify(api.requests[0].messages)).toContain("Política");
    expect(JSON.stringify(api.requests[0].messages)).not.toContain("7 dias");
    const [result] = api.requests[1].messages.at(-1).content;
    expect(JSON.parse(result.content).trechos[0]).toMatchObject({ ref, documento: "Política", pagina: 2 });

    const saved = await call(conversationItem, "GET", { conversationId: answer.conversationId }, ana);
    expect((await saved.json()).conversation.sources).toHaveLength(1);
  });

  test("o chat recebe o motivo quando o documento não foi lido", async () => {
    const id = await added("digitalizado.pdf", makePdf([[]]));
    script = [{ tools: [{ name: "read_document", input: { document_id: id, from: 1 } }] }, { text: "Não consegui ler." }];
    api.requests.length = 0;
    await ask("Resuma o documento");
    const [result] = api.requests[1].messages.at(-1).content;
    expect(result).toMatchObject({ is_error: true, content: expect.stringContaining("NO_TEXT") });
  });

  test("o Claude por MCP busca, lê em partes e recebe links para o trecho", async () => {
    const id = await added("longo.txt", Array.from({ length: 40 }, (_, i) => `Item ${i + 1}. ${"palavra ".repeat(90)}`).join("\n\n"), { name: "Longo" });
    const { key } = await (await call(keys, "POST", {}, ana, { name: "Mac" })).json();
    /** @param {string} name @param {object} input */
    async function use(name, input) {
      const response = await mcp.POST(
        new Request(`${APP_URL}/api/mcp`, {
          method: "POST",
          headers: { authorization: `Bearer ${key}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: { project_id: projectId, ...input } } }),
        }),
      );
      return (await response.json()).result.content[0].text;
    }
    expect(await use("read_project", {})).toContain(`"id":"${id}","nome":"Longo"`);
    const first = JSON.parse(await use("search_documents", { query: "item 37", document_id: "" })).trechos[0];
    expect(first.texto).toContain("Item 37.");
    expect(first.link).toMatch(new RegExp(`^${APP_URL}/projetos/${projectId}/documentos/${id}\\?trecho=\\d+#trecho-\\d+$`));

    let text = "";
    let parts = 0;
    for (let from = 1; from; parts += 1) {
      const part = JSON.parse(await use("read_document", { document_id: id, from }));
      text += part.trechos.map((/** @type {any} */ passage) => passage.texto).join("\n");
      from = part.continua_em;
    }
    expect(parts).toBeGreaterThan(1);
    expect(text.match(/Item \d+\./g)).toHaveLength(40);
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import * as chat from "#src/app/api/projects/[id]/chat/route.js";
import * as contextList from "#src/app/api/projects/[id]/context/route.js";
import * as contextItem from "#src/app/api/projects/[id]/context/[itemId]/route.js";
import * as conversations from "#src/app/api/projects/[id]/conversations/route.js";
import * as conversationItem from "#src/app/api/projects/[id]/conversations/[conversationId]/route.js";
import * as diagrams from "#src/app/api/projects/[id]/diagrams/route.js";
import * as diagramItem from "#src/app/api/projects/[id]/diagrams/[diagramId]/route.js";
import * as versions from "#src/app/api/projects/[id]/diagrams/[diagramId]/versions/route.js";
import * as suggestions from "#src/app/api/projects/[id]/suggestions/[suggestionId]/route.js";
import * as projects from "#src/app/api/projects/route.js";
import { db } from "#src/lib/db.js";
import { env } from "#src/lib/env.js";
import { REPLY } from "#src/services/ai/config.js";
import { startFakeAnthropic } from "../support/fake-anthropic.js";
import { request, resetDatabase, signedInUser } from "./helpers.js";

/** @typedef {Awaited<ReturnType<typeof signedInUser>>} User */
/** @type {User} */ let ana;
/** @type {User} */ let bia;
/** @type {string} */ let projectId;
/** @type {Awaited<ReturnType<typeof startFakeAnthropic>>} */ let api;
/** @type {import("../support/fake-anthropic.js").Script[]} */ let script = [];

/** @param {Record<string, any>} route @param {string} method @param {Record<string, string>} params @param {string} [cookie] @param {unknown} [body] @returns {Promise<Response>} */
const call = (route, method, params, cookie, body) =>
  route[method](request("/api", { method, cookie, body }), { params: Promise.resolve(params) });

/** @param {Response} response @returns {Promise<any[]>} */
const eventsOf = async (response) => (await response.text()).trim().split("\n").map((line) => JSON.parse(line));

/** @param {string} text @param {object} [options] @param {User} [user] */
async function ask(text, options = {}, user = ana) {
  const response = await call(chat, "POST", { id: projectId }, user.cookie, { text, ...options });
  expect(response.status).toBe(200);
  const events = await eventsOf(response);
  const last = events.at(-1);
  return {
    ...last,
    conversationId: events[0].conversationId,
    text: events.flatMap((event) => (event.type === "text" ? [event.delta] : [])).join(""),
    activity: events.flatMap((event) => (event.type === "activity" ? [event.value] : [])),
  };
}

/** @param {User} member @param {"EDITOR" | "COMMENTER" | "VIEWER"} role */
const join = (member, role) => db().projectMember.create({ data: { projectId, userId: member.id, role } });

/** @param {string} id @param {string} kind @param {string} label */
const node = (id, kind, label) => ({ id, kind, label, parent_id: "", props: [] });
/** @param {string} source @param {string} target */
const edge = (source, target) => ({ source, target, label: "", props: [] });
const newFlow = {
  name: "propose_new_diagram",
  input: {
    name: "Cadastro",
    type: "flowchart",
    summary: "Fluxo de cadastro com confirmação.",
    nodes: [node("a", "flow.start", "Início"), node("b", "flow.task", "Preencher dados"), node("c", "flow.end", "Fim")],
    edges: [edge("a", "b"), edge("b", "c")],
  },
};
/** @param {string} diagramId @param {object} changes */
const changeFlow = (diagramId, changes) => ({
  name: "propose_diagram_changes",
  input: {
    diagram_id: diagramId,
    summary: "Mudança proposta.",
    add_nodes: [],
    update_nodes: [],
    remove_nodes: [],
    add_edges: [],
    update_edges: [],
    remove_edges: [],
    ...changes,
  },
});
/** @param {string} suggestionId @param {unknown} body @param {User} [user] */
const decide = (suggestionId, body, user = ana) =>
  call(suggestions, "POST", { id: projectId, suggestionId }, user.cookie, body);
/** @param {string} diagramId */
const readDiagram = async (diagramId) =>
  (await (await call(diagramItem, "GET", { id: projectId, diagramId }, ana.cookie)).json()).diagram;
/** Cria pela IA o diagrama usado nos testes de mudança. */
async function acceptedFlow() {
  script = [{ tools: [newFlow] }];
  const { suggestion, conversationId } = await ask("Crie o fluxo de cadastro");
  const { diagramId } = await (await decide(suggestion.id, { decision: "accept" })).json();
  return { diagramId, conversationId, diagram: await readDiagram(diagramId) };
}

const defaults = { ...env() };
beforeAll(async () => {
  api = await startFakeAnthropic(() => script.shift() ?? { text: "Resposta." });
  process.env.ANTHROPIC_BASE_URL = api.url;
});
afterAll(() => api.close());
beforeEach(async () => {
  Object.assign(env(), defaults);
  script = [];
  api.requests.length = 0;
  await resetDatabase();
  ana = await signedInUser("Ana");
  bia = await signedInUser("Bia");
  const response = await call(projects, "POST", {}, ana.cookie, { name: "Loja" });
  projectId = (await response.json()).project.id;
});

describe("conversa", () => {
  test("responde, guarda o histórico e continua com o mesmo início", async () => {
    script = [{ text: "Olá, **Ana**." }, { text: "Claro." }];
    const first = await ask("Oi");
    expect(first).toMatchObject({ status: "DONE", text: "Olá, **Ana**.", suggestion: null });
    const second = await ask("Explique melhor", { conversationId: first.conversationId });
    expect(second.conversationId).toBe(first.conversationId);

    const [one, two] = api.requests;
    expect(two.system).toEqual(one.system);
    expect(two.tools).toEqual(one.tools);
    expect(two.messages.slice(0, 1)).toEqual(one.messages);
    // O raciocínio volta intacto, com a assinatura.
    expect(two.messages[1].content[0]).toMatchObject({ type: "thinking", thinking: "", signature: expect.stringMatching(/^sig-/) });
    // O contexto não se repete quando nada mudou.
    expect(two.messages[2].content).toEqual([{ type: "text", text: "Explique melhor" }]);

    const saved = await call(conversationItem, "GET", { id: projectId, conversationId: first.conversationId }, ana.cookie);
    const { conversation } = await saved.json();
    expect(conversation).toMatchObject({ title: "Oi", running: false });
    expect(conversation.messages).toMatchObject([
      { request: "Oi", reply: "Olá, **Ana**.", status: "DONE" },
      { request: "Explique melhor", reply: "Claro.", status: "DONE" },
    ]);
    // O conteúdo trocado com a IA não vai para o navegador.
    expect(conversation.messages[0]).not.toHaveProperty("turns");
  });

  test("lê outro diagrama antes de responder", async () => {
    const { diagramId } = await acceptedFlow();
    script = [{ text: "Vou ver.", tools: [{ name: "read_diagram", input: { diagram_id: diagramId } }] }, { text: "Está bom." }];
    const answer = await ask("O cadastro está bom?");
    expect(answer.activity).toContain("reading");
    expect(answer.text).toBe("Vou ver.\n\nEstá bom.");
    const result = api.requests.at(-1).messages.at(-1).content[0];
    expect(result.type).toBe("tool_result");
    expect(JSON.parse(result.content)).toMatchObject({ id: diagramId, nodes: [{ label: "Início" }, {}, {}] });
  });

  test("envia o contexto do projeto e nunca o de outro", async () => {
    const other = (await (await call(projects, "POST", {}, ana.cookie, { name: "Secreto" })).json()).project.id;
    await call(contextList, "POST", { id: other }, ana.cookie, { kind: "NOTE", text: "dado de outro projeto" });
    await call(contextList, "POST", { id: projectId }, ana.cookie, { kind: "DECISION", text: "Usar PostgreSQL" });
    const foreign = await call(diagrams, "POST", { id: other }, ana.cookie, { name: "Plano secreto", type: "mindmap" });
    const foreignId = (await foreign.json()).diagram.id;
    script = [{ tools: [{ name: "read_diagram", input: { diagram_id: foreignId } }] }, { text: "Não encontrei." }];
    await ask("O que você sabe?");
    const sent = JSON.stringify(api.requests);
    expect(sent).toContain("Usar PostgreSQL");
    expect(sent).not.toMatch(/outro projeto|Secreto|secreto/);
    expect(sent).not.toContain(ana.email);
    expect(api.requests[1].messages.at(-1).content[0]).toMatchObject({ is_error: true });
  });

  test("falha não entra na conversa com a IA", async () => {
    script = [{ text: "Primeira." }, { status: 529 }, { status: 529 }, { status: 529 }];
    const { conversationId } = await ask("Um");
    expect(await ask("Dois", { conversationId })).toMatchObject({ status: "FAILED", errorCode: "AI_BUSY" });
    script = [{ text: "Três." }];
    await ask("Três", { conversationId });
    expect(api.requests.at(-1).messages.map((/** @type {any} */ { role }) => role)).toEqual(["user", "assistant", "user"]);
    expect(JSON.stringify(api.requests.at(-1).messages)).not.toContain("Dois");
  });

  test("falta de crédito é diferente de falha", async () => {
    script = [{ status: 400, message: "Your credit balance is too low to access the Anthropic API." }, { status: 400 }];
    expect(await ask("Um")).toMatchObject({ status: "FAILED", errorCode: "AI_NO_CREDIT" });
    expect(await ask("Dois")).toMatchObject({ status: "FAILED", errorCode: "AI_UNAVAILABLE" });
  });

  test("recusa do modelo vira mensagem própria", async () => {
    script = [{ stop: "refusal" }];
    expect(await ask("Pedido")).toMatchObject({ status: "FAILED", errorCode: "AI_REFUSED" });
  });

  test("fechar a conexão interrompe a chamada e libera a conversa", async () => {
    script = [{ text: "Começando agora", hang: true }];
    const response = await call(chat, "POST", { id: projectId }, ana.cookie, { text: "Longo" });
    const reader = /** @type {ReadableStream<Uint8Array>} */ (response.body).getReader();
    const decoder = new TextDecoder();
    let received = "";
    while (!received.includes("agora")) received += decoder.decode((await reader.read()).value);
    const { conversationId } = JSON.parse(received.split("\n")[0]);
    const busy = await call(chat, "POST", { id: projectId }, ana.cookie, { text: "Outro", conversationId });
    expect(busy.status).toBe(409);

    const before = api.closed.count;
    await reader.cancel();
    await expect.poll(() => api.closed.count).toBe(before + 1);
    await expect.poll(async () => (await db().chatMessage.findFirstOrThrow()).status).toBe("CANCELED");
    // Uma chamada interrompida continua contando no limite.
    expect(await db().aiUsage.findFirstOrThrow()).toMatchObject({ estimated: true, costMicros: expect.any(Number) });
    expect((await db().aiUsage.findFirstOrThrow()).costMicros).toBeGreaterThan(0);

    await ask("Na verdade, seja breve", { conversationId });
    expect(JSON.stringify(api.requests.at(-1).messages[1])).toContain("interrompida pela pessoa");
  });
});

describe("propostas", () => {
  test("propor não muda nada, e aceitar cria o diagrama", async () => {
    script = [{ tools: [newFlow] }];
    const { suggestion, text } = await ask("Crie o fluxo de cadastro");
    expect(text).toBe("Fluxo de cadastro com confirmação.");
    expect(suggestion).toMatchObject({ name: "Cadastro", type: "flowchart", diagramId: null, status: "PENDING" });
    expect(await db().diagram.count()).toBe(0);
    const response = await decide(suggestion.id, { decision: "accept" });
    const { diagramId, status } = await response.json();
    expect(status).toBe("ACCEPTED");
    expect((await readDiagram(diagramId)).content).toMatchObject({ nodes: [{ label: "Início" }, {}, {}], edges: [{}, {}] });
    expect((await decide(suggestion.id, { decision: "accept" })).status).toBe(409);
    expect(await db().diagram.count()).toBe(1);
  });

  test("corrige uma proposta inválida antes de entregar", async () => {
    const broken = { ...newFlow, input: { ...newFlow.input, edges: [edge("a", "não existe")] } };
    script = [{ tools: [broken] }, { tools: [newFlow] }];
    const answer = await ask("Crie");
    expect(answer).toMatchObject({ status: "DONE", suggestion: { name: "Cadastro" } });
    expect(answer.activity).toContain("fixing");
    expect(api.requests[1].messages.at(-1).content[0]).toMatchObject({ type: "tool_result", is_error: true });
  });

  test("desiste no limite de tentativas inválidas, sem proposta", async () => {
    const broken = { ...newFlow, input: { ...newFlow.input, nodes: [] } };
    script = Array.from({ length: 10 }, () => ({ tools: [broken] }));
    expect(await ask("Crie")).toMatchObject({ status: "FAILED", errorCode: "AI_INVALID_OUTPUT", suggestion: null });
    expect(api.requests).toHaveLength(REPLY.maxSteps);
    expect(await db().suggestion.count()).toBe(0);
  });

  test("não usa uma ferramenta de resposta cortada", async () => {
    script = [{ tools: [newFlow], stop: "max_tokens" }];
    expect(await ask("Crie")).toMatchObject({ status: "FAILED", errorCode: "AI_INVALID_OUTPUT" });
    expect(await db().suggestion.count()).toBe(0);
  });

  test("aceita só parte, com versão anterior guardada, e conta à IA", async () => {
    const { diagramId, diagram, conversationId } = await acceptedFlow();
    const [start, task] = diagram.content.nodes;
    script = [
      {
        tools: [
          changeFlow(diagramId, {
            add_nodes: [node("novo", "flow.task", "Validar e-mail")],
            update_nodes: [{ id: task.id, set: [{ key: "label", value: "Informar dados" }] }],
          }),
        ],
      },
    ];
    const { suggestion } = await ask("Valide o e-mail", { diagramId, conversationId, selection: [task.id] });
    const sent = JSON.stringify(api.requests.at(-1).messages.at(-1));
    expect(sent).toContain("aceitou a proposta inteira");
    expect(sent).toContain("selecionados");
    expect(sent).not.toContain("position");

    const response = await decide(suggestion.id, { decision: "accept", revision: diagram.revision, items: [`node:${task.id}`] });
    expect(await response.json()).toMatchObject({ status: "PARTIAL", diagramId });
    const after = await readDiagram(diagramId);
    expect(after.content.nodes.map((/** @type {any} */ { label }) => label)).toEqual([start.label, "Informar dados", "Fim"]);
    const listed = await (await call(versions, "GET", { id: projectId, diagramId }, ana.cookie)).json();
    expect(listed.versions).toMatchObject([{ reason: "PROPOSAL" }]);

    await ask("E agora?", { diagramId, conversationId });
    expect(JSON.stringify(api.requests.at(-1).messages.at(-1))).toContain("aceitou só parte");
  });

  test("aceitar sobre uma revisão antiga não sobrescreve", async () => {
    const { diagramId, diagram } = await acceptedFlow();
    script = [{ tools: [changeFlow(diagramId, { add_nodes: [node("novo", "flow.task", "Outra")] })] }];
    const { suggestion } = await ask("Mude", { diagramId });
    expect((await decide(suggestion.id, { decision: "accept", revision: diagram.revision + 1 })).status).toBe(409);
    expect((await readDiagram(diagramId)).revision).toBe(diagram.revision);
  });

  test("recusar não muda o diagrama", async () => {
    const { diagramId, diagram } = await acceptedFlow();
    script = [{ tools: [changeFlow(diagramId, { remove_nodes: [diagram.content.nodes[1].id] })] }];
    const { suggestion } = await ask("Remova", { diagramId });
    expect(await (await decide(suggestion.id, { decision: "reject" })).json()).toMatchObject({ status: "REJECTED" });
    expect((await readDiagram(diagramId)).content).toEqual(diagram.content);
  });
});

describe("simulação", () => {
  const none = { kind: "none", value: "" };
  const rules = (/** @type {string} */ diagramId, /** @type {object[]} */ nodes, /** @type {object[]} */ edges = []) => ({
    name: "propose_simulation_rules",
    input: { diagram_id: diagramId, summary: "O valor passa a ser pedido no início.", nodes, edges },
  });
  const run = (/** @type {string} */ diagramId, /** @type {object[]} */ inputs) => ({ name: "run_simulation", input: { diagram_id: diagramId, inputs, failures: [] } });

  test("propõe regras, corrige as inválidas e explica o que o motor calculou", async () => {
    const { diagramId, diagram } = await acceptedFlow();
    const start = diagram.content.nodes.find((/** @type {any} */ item) => item.kind === "flow.start");
    const total = { target: "total", op: "multiply", a: { kind: "field", value: "valor" }, b: { kind: "number", value: "2" } };
    const written = { id: start.id, inputs: [{ name: "valor", type: "number", required: true }], validations: [], transforms: [total] };
    script = [
      { tools: [rules(diagramId, [{ ...written, transforms: [{ ...total, b: none }] }])] },
      { tools: [rules(diagramId, [written])] },
    ];
    const { suggestion } = await ask("Crie as regras", { diagramId });
    expect(JSON.stringify(api.requests.at(-1).messages.at(-1))).toContain("INVALID_RULE");
    expect((await readDiagram(diagramId)).content).toEqual(diagram.content);
    expect((await decide(suggestion.id, { decision: "accept", revision: diagram.revision })).status).toBe(200);

    script = [{ tools: [run(diagramId, [{ name: "valor", value: "21" }])] }, { text: "O total foi 42." }];
    const { text, activity } = await ask("Simule com 21", { diagramId });
    expect(text).toBe("O total foi 42.");
    expect(activity).toContain("simulating");
    const result = JSON.stringify(api.requests.at(-1).messages.at(-1));
    expect(result).toContain("valores_no_fim");
    expect(result).toContain("42");
    expect(await db().simulationExecution.count()).toBe(1);
  });

  test("não simula um diagrama de outro projeto nem valores do tipo errado", async () => {
    const { diagramId } = await acceptedFlow();
    script = [{ tools: [run("8c1b0e0e-1111-4111-8111-111111111111", [])] }, { tools: [run(diagramId, [{ name: "x", value: "1" }])] }, { text: "Não deu." }];
    await ask("Simule", { diagramId });
    const sent = JSON.stringify(api.requests.at(-1).messages);
    expect(sent).toContain("DIAGRAM_NOT_FOUND");
    expect(sent).toContain("UNKNOWN_INPUT");
    expect(await db().simulationExecution.count()).toBe(0);
  });
});

describe("limites", () => {
  test("registra o custo real de cada chamada", async () => {
    await ask("Oi");
    // 10 × 4 + 1000 × 5 + 2000 × 0,2 + 100 × 20 milionésimos de dólar.
    expect(await db().aiUsage.findMany()).toMatchObject([
      { userId: ana.id, projectId, model: "claude-opus-5-6", outputTokens: 100, costMicros: 7440, estimated: false },
    ]);
  });

  test("bloqueia antes de chamar a IA", async () => {
    env().AI_LIMIT_USER_USD = 0.01;
    expect(await ask("Oi")).toMatchObject({ status: "FAILED", errorCode: "AI_LIMIT_USER" });
    Object.assign(env(), { AI_LIMIT_USER_USD: 5, AI_LIMIT_PROJECT_USD: 0.01 });
    expect(await ask("Oi")).toMatchObject({ status: "FAILED", errorCode: "AI_LIMIT_PROJECT" });
    expect(api.requests).toHaveLength(0);
  });

  test("pedidos simultâneos não passam juntos pela mesma folga", async () => {
    await ask("Oi");
    const [{ costMicros }] = await db().aiUsage.findMany();
    // Sobra espaço para uma reserva, não para duas.
    env().AI_LIMIT_USER_USD = (costMicros + 300_000) / 1e6;
    const results = await Promise.all([ask("Um"), ask("Dois"), ask("Três")]);
    expect(results.filter(({ errorCode }) => errorCode === "AI_LIMIT_USER").length).toBeGreaterThanOrEqual(1);
    expect(results.some(({ status }) => status === "DONE")).toBe(true);
  });

  test("sem chave, avisa e não cria conversa", async () => {
    env().ANTHROPIC_API_KEY = "";
    const response = await call(chat, "POST", { id: projectId }, ana.cookie, { text: "Oi" });
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("AI_NOT_CONFIGURED");
    expect(await db().conversation.count()).toBe(0);
  });
});

describe("permissões", () => {
  test("quem não participa não vê nada", async () => {
    script = [{ tools: [newFlow] }];
    const { conversationId, suggestion } = await ask("Crie");
    const statuses = await Promise.all([
      call(chat, "POST", { id: projectId }, bia.cookie, { text: "Oi" }),
      call(conversations, "GET", { id: projectId }, bia.cookie),
      call(conversationItem, "GET", { id: projectId, conversationId }, bia.cookie),
      call(suggestions, "GET", { id: projectId, suggestionId: suggestion.id }, bia.cookie),
      decide(suggestion.id, { decision: "accept" }, bia),
      call(contextList, "GET", { id: projectId }, bia.cookie),
    ]);
    expect(statuses.map(({ status }) => status)).toEqual([404, 404, 404, 404, 404, 404]);
    expect((await call(chat, "POST", { id: projectId }, undefined, { text: "Oi" })).status).toBe(401);
  });

  test("a conversa é só de quem a começou, mesmo dentro do projeto", async () => {
    await join(bia, "EDITOR");
    const { conversationId } = await ask("Particular");
    expect((await call(conversationItem, "GET", { id: projectId, conversationId }, bia.cookie)).status).toBe(404);
    expect((await call(conversationItem, "DELETE", { id: projectId, conversationId }, bia.cookie)).status).toBe(404);
    expect((await call(chat, "POST", { id: projectId }, bia.cookie, { text: "Oi", conversationId })).status).toBe(404);
    expect((await (await call(conversations, "GET", { id: projectId }, bia.cookie)).json()).conversations).toEqual([]);
    expect((await call(conversationItem, "DELETE", { id: projectId, conversationId }, ana.cookie)).status).toBe(204);
  });

  test("quem comenta conversa, mas não decide nem muda o contexto; quem só vê não usa a IA", async () => {
    await join(bia, "COMMENTER");
    script = [{ tools: [newFlow] }];
    const { suggestion } = await ask("Crie", {}, bia);
    expect((await decide(suggestion.id, { decision: "accept" }, bia)).status).toBe(403);
    expect((await call(contextList, "POST", { id: projectId }, bia.cookie, { kind: "NOTE", text: "x" })).status).toBe(403);
    await db().projectMember.updateMany({ where: { userId: bia.id }, data: { role: "VIEWER" } });
    expect((await call(chat, "POST", { id: projectId }, bia.cookie, { text: "Oi" })).status).toBe(403);
  });
});

test("contexto: cria, edita, valida e exclui", async () => {
  const created = await call(contextList, "POST", { id: projectId }, ana.cookie, { kind: "REQUIREMENT", text: " Pagar com Pix " });
  expect(created.status).toBe(201);
  const { item } = await created.json();
  expect(item.text).toBe("Pagar com Pix");
  const ref = { id: projectId, itemId: item.id };
  expect((await call(contextItem, "PATCH", ref, ana.cookie, { kind: "DECISION", text: "Só Pix" })).status).toBe(204);
  expect((await call(contextItem, "PATCH", ref, ana.cookie, { kind: "DECISION", text: " " })).status).toBe(400);
  const { items } = await (await call(contextList, "GET", { id: projectId }, ana.cookie)).json();
  expect(items).toMatchObject([{ kind: "DECISION", text: "Só Pix" }]);
  expect((await call(contextItem, "DELETE", ref, ana.cookie)).status).toBe(204);
  expect((await call(contextItem, "DELETE", ref, ana.cookie)).status).toBe(404);
});

import { ZodError, z } from "zod";
import {
  SYSTEM,
  TOOLS,
  contractId,
  describeContext,
  describeDiagram,
  describeDocuments,
  describePassages,
  readDiagramSchema,
  readDocumentSchema,
  readSimulationSchema,
  runSimulationSchema,
  searchDocumentsSchema,
} from "./prompt.js";
import {
  beginReply,
  findConversation,
  findConversationState,
  finishReply,
  insertConversation,
  listConversationsOf,
  removeConversation,
  reserveUsage,
  settleUsage,
  suggestionStatuses,
} from "./repository.js";
import { chatRequestSchema, titleOf } from "#src/domain/ai/chat.js";
import { refsIn } from "#src/domain/documents/document.js";
import { DomainError } from "#src/domain/errors.js";
import { listContext } from "#src/features/context/service.js";
import { getDiagram, getSuggestion, listDiagrams, proposeChanges, proposeDiagram, proposeRules } from "#src/features/diagrams/service.js";
import { listDocuments, readPassages, resolveSources, searchProjectKnowledge } from "#src/features/documents/service.js";
import { authorizeProject } from "#src/features/projects/service.js";
import { describeExecution } from "#src/features/simulation/explain.js";
import { getExecution, simulateWritten } from "#src/features/simulation/service.js";
import { env } from "#src/lib/env.js";
import { CanceledError, aiConfigured, generate } from "#src/services/ai/client.js";
import { REPLY, costOf, roughTokens } from "#src/services/ai/config.js";

/** @typedef {import("#src/lib/auth.js").Actor} Actor */
/** @typedef {import("#src/domain/ai/chat.js").ChatEvent} ChatEvent */
/** @typedef {import("#src/services/ai/client.js").Turn} Turn */
/** @typedef {import("#src/services/ai/config.js").Usage} Usage */
/** @typedef {import("./repository.js").ConversationState} ConversationState */
/** @typedef {{ id: string, conversationId: string }} ConversationRef projeto e conversa, como nas rotas */

const DAY = 24 * 60 * 60 * 1000;
/** Saída reservada por chamada, acima do uso comum. O valor real entra no fim. */
const RESERVED_OUTPUT = 8000;

export { aiConfigured };

/** @param {Actor} actor @param {string} projectId */
async function scopeFor(actor, projectId) {
  await authorizeProject(actor, projectId, "ai.use");
  return { projectId, userId: actor.userId };
}

/** @param {Actor} actor @param {string} projectId */
export const listConversations = async (actor, projectId) => listConversationsOf(await scopeFor(actor, projectId));

/** @param {Actor} actor @param {ConversationRef} ref */
export async function getConversation(actor, { id: projectId, conversationId }) {
  const scope = await scopeFor(actor, projectId);
  const valid = z.uuid().safeParse(conversationId).success;
  const conversation = valid ? await findConversation(scope, conversationId) : null;
  if (!conversation) throw new DomainError("CONVERSATION_NOT_FOUND");
  const { busyUntil, messages, ...rest } = conversation;
  const sources = await resolveSources(actor, projectId, refsIn(messages.map(({ reply }) => reply).join("\n")));
  const running = busyUntil !== null && busyUntil > new Date();
  return {
    ...rest,
    running,
    sources,
    // Uma resposta que ficou aberta depois do prazo foi interrompida no servidor.
    messages: messages.map((message) =>
      message.status === "RUNNING" && !running ? { ...message, status: "FAILED", errorCode: "AI_UNAVAILABLE" } : message,
    ),
  };
}

/** @param {Actor} actor @param {ConversationRef} ref */
export async function deleteConversation(actor, { id: projectId, conversationId }) {
  const scope = await scopeFor(actor, projectId);
  const valid = z.uuid().safeParse(conversationId).success;
  if (!valid || !(await removeConversation(scope, conversationId))) throw new DomainError("CONVERSATION_NOT_FOUND");
}

/**
 * Prepara uma resposta. Tudo o que pode ser recusado é recusado aqui, antes de
 * começar a enviar; `run` gera a resposta e nunca lança.
 * @param {Actor} actor @param {string} projectId @param {unknown} input
 */
export async function startReply(actor, projectId, input) {
  const project = await authorizeProject(actor, projectId, "ai.use");
  const scope = { projectId, userId: actor.userId };
  const request = chatRequestSchema.parse(input);
  if (!aiConfigured()) throw new DomainError("AI_NOT_CONFIGURED");
  const [items, diagrams, documents, open] = await Promise.all([
    listContext(actor, projectId),
    listDiagrams(actor, projectId),
    listDocuments(actor, projectId),
    request.diagramId ? getDiagram(actor, { id: projectId, diagramId: request.diagramId }) : null,
  ]);
  if (request.conversationId) {
    const state = await findConversationState(scope, request.conversationId);
    if (!state) throw new DomainError("CONVERSATION_NOT_FOUND");
    if ((state.tokens ?? 0) > REPLY.maxHistoryTokens) throw new DomainError("AI_CONVERSATION_TOO_LONG");
  }
  const conversationId = request.conversationId ?? (await insertConversation(scope, titleOf(request.text)));
  const contract = contractId();
  const { messageId, state, history } = await beginReply(scope, conversationId, {
    request: request.text,
    contract,
    until: new Date(Date.now() + REPLY.timeoutMs + 30_000),
  });

  /** @param {(event: ChatEvent) => void} emit @param {AbortSignal} cancel */
  async function run(emit, cancel) {
    let reply = "";
    /** @type {Turn[]} */
    let turns = [];
    /** @type {ConversationState | undefined} */
    let next;
    /** @type {"DONE" | "CANCELED" | "FAILED"} */
    let status = "DONE";
    /** @type {string | null} */
    let errorCode = null;
    /** @type {string | undefined} */
    let suggestionId;
    emit({ type: "started", conversationId, messageId });
    try {
      const statuses = await suggestionStatuses(scope, (state.pending ?? []).flatMap(({ suggestionId: id }) => id ?? []));
      const opening = openingTurn({ state, statuses, context: describeContext(project, items), diagrams, documents, open, request });
      turns = [opening.turn];
      next = opening.state;
      const result = await converse({
        history: withoutForeignThinking(history, contract),
        turns,
        scope,
        actor,
        messageId,
        cancel,
        emit: (event) => {
          if (event.type === "text") reply += event.delta;
          emit(event);
        },
      });
      suggestionId = result.suggestionId;
      next = { ...next, pending: result.pending, tokens: result.tokens };
    } catch (error) {
      if (error instanceof CanceledError) status = "CANCELED";
      else {
        status = "FAILED";
        errorCode = error instanceof DomainError ? error.code : "UNEXPECTED";
        if (errorCode === "UNEXPECTED") console.error("[ia] erro inesperado", error);
      }
      // O que falhou sai da conversa com a IA. O que a pessoa interrompeu fica,
      // para um “na verdade…” logo depois fazer sentido.
      if (status === "CANCELED" && turns.length) {
        turns = [turns[0], { role: "assistant", content: `${reply}\n\n(Resposta interrompida pela pessoa.)`.trim() }];
        next = { ...next, pending: [] };
      } else {
        turns = [];
        next = undefined;
      }
    }
    try {
      await finishReply(conversationId, messageId, { status, reply, errorCode, turns, state: next });
      const suggestion = suggestionId ? await getSuggestion(actor, { id: projectId, suggestionId }) : null;
      const sources = await resolveSources(actor, projectId, refsIn(reply));
      emit({
        type: "finished",
        status,
        errorCode,
        sources,
        suggestion: suggestion && {
          id: suggestion.id,
          name: suggestion.name,
          type: suggestion.type,
          diagramId: suggestion.diagramId,
          status: suggestion.status,
        },
      });
    } catch (error) {
      console.error("[ia] a resposta não foi guardada", error);
      emit({ type: "finished", status: "FAILED", errorCode: "UNEXPECTED", sources: [], suggestion: null });
    }
  }
  return { conversationId, messageId, run };
}

/**
 * O raciocínio guardado só vale com as instruções e o modelo que o geraram. Tira
 * o que veio antes da última troca, e mantém o texto e as ferramentas.
 * @param {{ turns: Turn[], contract: string }[]} history @param {string} contract
 */
export function withoutForeignThinking(history, contract) {
  const boundary = history.findLastIndex((entry) => entry.contract !== contract);
  return history.flatMap(({ turns }, i) =>
    i > boundary
      ? turns
      : turns.map((turn) =>
          Array.isArray(turn.content)
            ? /** @type {Turn} */ ({ ...turn, content: turn.content.filter(({ type }) => type !== "thinking" && type !== "redacted_thinking") })
            : turn,
        ),
  );
}

/** @type {Record<string, "reading" | "consulting" | "simulating">} */
const ACTIVITIES = { read_diagram: "reading", search_documents: "consulting", read_document: "consulting", run_simulation: "simulating", read_simulation: "reading" };

const PROPOSALS = { propose_new_diagram: proposeDiagram, propose_diagram_changes: proposeChanges, propose_simulation_rules: proposeRules };

/** @type {Record<string, string>} */
const OUTCOMES = {
  PENDING: "Proposta entregue. A pessoa ainda não decidiu.",
  ACCEPTED: "A pessoa aceitou a proposta inteira.",
  PARTIAL: "A pessoa aceitou só parte da proposta. O diagrama enviado mostra o resultado.",
  REJECTED: "A pessoa recusou a proposta. Nada mudou.",
};

/**
 * Mensagem que abre a rodada: o resultado das propostas anteriores, o que mudou
 * no projeto desde o último envio e o pedido. O que já foi enviado não se repete.
 * @param {object} input
 * @param {ConversationState} input.state
 * @param {Map<string, string>} input.statuses
 * @param {string} input.context
 * @param {{ id: string, name: string, type: string }[]} input.diagrams
 * @param {Parameters<typeof describeDocuments>[0]} input.documents
 * @param {Awaited<ReturnType<typeof getDiagram>> | null} input.open
 * @param {{ text: string, selection: string[] }} input.request
 * @returns {{ turn: Turn, state: ConversationState }}
 */
export function openingTurn({ state, statuses, context, diagrams, documents, open, request }) {
  /** @type {string[]} */
  const parts = [];
  const list = JSON.stringify(diagrams.map(({ id, name, type }) => ({ id, name, type })).sort((a, b) => (a.id < b.id ? -1 : 1)));
  const files = documents.length ? JSON.stringify(describeDocuments(documents)) : "";
  const known = `${context}\n${list}${files && `\n${files}`}`;
  if (state.context !== known) parts.push(`<contexto_do_projeto>${context}</contexto_do_projeto>`, `<diagramas_do_projeto>${list}</diagramas_do_projeto>`, `<documentos_do_projeto>${files || "nenhum"}</documentos_do_projeto>`);
  const sent = { ...state.diagrams };
  if (open) {
    if (sent[open.id] !== open.revision) parts.push(`<diagrama_aberto>${describeDiagram(open)}</diagrama_aberto>`);
    else parts.push(`<diagrama_aberto>${JSON.stringify({ id: open.id, name: open.name, situacao: "sem mudanças desde o último envio" })}</diagrama_aberto>`);
    sent[open.id] = open.revision;
    const ids = new Set([...open.content.nodes, ...open.content.edges].map(({ id }) => id));
    const selection = request.selection.filter((id) => ids.has(id));
    if (selection.length) parts.push(`<selecionados>${JSON.stringify(selection)}</selecionados>`);
  }
  return {
    turn: {
      role: "user",
      content: [
        ...(state.pending ?? []).map(({ toolUseId, suggestionId, content }) => ({
          type: /** @type {const} */ ("tool_result"),
          tool_use_id: toolUseId,
          content: content ?? (OUTCOMES[statuses.get(suggestionId ?? "") ?? ""] ?? "O diagrama desta proposta foi excluído."),
        })),
        ...(parts.length ? [{ type: /** @type {const} */ ("text"), text: parts.join("\n") }] : []),
        { type: "text", text: request.text },
      ],
    },
    state: { ...state, context: known, diagrams: sent },
  };
}

/**
 * Conversa com o modelo até ele responder ou entregar uma proposta válida.
 * `turns` recebe cada mensagem trocada.
 * @param {object} input
 * @param {Turn[]} input.history
 * @param {Turn[]} input.turns
 * @param {{ projectId: string, userId: string }} input.scope
 * @param {Actor} input.actor
 * @param {string} input.messageId
 * @param {AbortSignal} input.cancel
 * @param {(event: ChatEvent) => void} input.emit
 */
async function converse({ history, turns, scope, actor, messageId, cancel, emit }) {
  const deadline = AbortSignal.timeout(REPLY.timeoutMs);
  /** Já há texto na tela, e o próximo começa outro parágrafo. */
  let breakNext = false;
  let retried = false;
  emit({ type: "activity", value: "thinking" });
  for (let step = 0; step < REPLY.maxSteps; step++) {
    const { content, stopReason, tokens } = await meteredCall(scope, messageId, [...history, ...turns], {
      cancel,
      deadline,
      onText: (delta) => {
        emit({ type: "text", delta: breakNext ? `\n\n${delta}` : delta });
        breakNext = false;
      },
      onTool: (name) => emit({ type: "activity", value: ACTIVITIES[name] ?? "proposing" }),
    });
    if (stopReason === "refusal") throw new DomainError("AI_REFUSED");
    if (stopReason === "model_context_window_exceeded") throw new DomainError("AI_CONVERSATION_TOO_LONG");
    if (stopReason === "schema_enforcement_failed" && !retried) {
      retried = true;
      continue;
    }
    const calls = content.flatMap((block) => (block.type === "tool_use" ? [block] : []));
    const texts = content.some((block) => block.type === "text" && block.text.trim());
    if (stopReason === "end_turn" && calls.length === 0 && texts) {
      turns.push({ role: "assistant", content });
      return { pending: [], tokens, suggestionId: undefined };
    }
    // Uma ferramenta só pode rodar se a resposta terminou por causa dela.
    if (stopReason !== "tool_use" || calls.length === 0) throw new DomainError("AI_INVALID_OUTPUT");
    turns.push({ role: "assistant", content });
    breakNext ||= texts;

    /** @type {{ toolUseId: string, suggestionId?: string, content?: string, failed?: boolean }[]} */
    const results = [];
    /** @type {{ id: string, summary: string } | undefined} */
    let proposal;
    for (const call of calls) {
      try {
        const content = await consult(actor, scope.projectId, call);
        if (content !== null) {
          results.push({ toolUseId: call.id, content });
        } else if (proposal) {
          results.push({ toolUseId: call.id, content: "Só uma proposta por resposta. Esta não foi entregue.", failed: true });
        } else {
          const propose = PROPOSALS[/** @type {keyof typeof PROPOSALS} */ (call.name)];
          if (!propose) throw new DomainError("AI_INVALID_OUTPUT");
          const id = await propose(actor, scope.projectId, messageId, call.input);
          proposal = { id, summary: z.object({ summary: z.string() }).parse(call.input).summary.trim() };
          results.push({ toolUseId: call.id, suggestionId: id });
        }
      } catch (error) {
        results.push({ toolUseId: call.id, content: explain(error), failed: true });
      }
    }
    if (proposal) {
      emit({ type: "text", delta: breakNext ? `\n\n${proposal.summary}` : proposal.summary });
      return { pending: results.map(({ failed: _, ...result }) => result), tokens, suggestionId: proposal.id };
    }
    if (results.some(({ failed }) => failed)) emit({ type: "activity", value: "fixing" });
    else emit({ type: "activity", value: "thinking" });
    turns.push({
      role: "user",
      content: results.map(({ toolUseId, content: text, failed }) => ({
        type: "tool_result",
        tool_use_id: toolUseId,
        content: text,
        ...(failed && { is_error: true }),
      })),
    });
  }
  throw new DomainError("AI_INVALID_OUTPUT");
}

/** Executa uma ferramenta que não propõe nada. As outras devolvem `null`. @param {Actor} actor @param {string} projectId @param {{ name: string, input: unknown }} call */
async function consult(actor, projectId, { name, input }) {
  /** @param {{ ref: string }} passage */
  const cite = ({ ref }) => ({ ref });
  if (name === "read_diagram") {
    const { diagram_id: diagramId } = readDiagramSchema.parse(input);
    return describeDiagram(await getDiagram(actor, { id: projectId, diagramId }));
  }
  if (name === "search_documents") {
    const { query, document_id: documentId } = searchDocumentsSchema.parse(input);
    const found = await searchProjectKnowledge(actor, projectId, query, documentId || undefined);
    return JSON.stringify({ trechos: describePassages(found, ({ ref, name: documento }) => ({ ref, documento })) });
  }
  if (name === "read_document") {
    const { document_id: documentId, from } = readDocumentSchema.parse(input);
    const part = await readPassages(actor, { id: projectId, documentId }, from);
    return JSON.stringify({ documento: part.name, trechos: describePassages(part.passages, cite), continua_em: part.next });
  }
  if (name === "run_simulation") {
    const { diagram_id: diagramId, ...run } = runSimulationSchema.parse(input);
    return describeExecution(await simulateWritten(actor, { id: projectId, diagramId }, run));
  }
  if (name === "read_simulation") {
    const { diagram_id: diagramId, simulation_id: executionId } = readSimulationSchema.parse(input);
    return describeExecution(await getExecution(actor, { id: projectId, diagramId, executionId: executionId || undefined }));
  }
  return null;
}

/** Erro previsto, em termos que o modelo consegue corrigir. O resto segue adiante. @param {unknown} error */
export function explain(error) {
  if (error instanceof ZodError) {
    return JSON.stringify({ erro: "formato inválido", campos: error.issues.slice(0, 10).map(({ path, message }) => `${path.join(".")}: ${message}`) });
  }
  if (error instanceof DomainError) return JSON.stringify({ erro: error.code, ...error.details });
  throw error;
}

/**
 * Uma chamada com o custo conferido antes e registrado depois.
 * @param {{ projectId: string, userId: string }} scope @param {string} messageId @param {Turn[]} messages
 * @param {Pick<Parameters<typeof generate>[0], "cancel" | "deadline" | "onText" | "onTool">} options
 */
async function meteredCall(scope, messageId, messages, options) {
  const { AI_MODEL: model, AI_LIMIT_USER_USD: user, AI_LIMIT_PROJECT_USD: project } = env();
  const estimate = {
    inputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: roughTokens(SYSTEM + JSON.stringify([TOOLS, messages])),
    outputTokens: RESERVED_OUTPUT,
  };
  const reserved = costOf(model, estimate);
  const usageId = await reserveUsage(scope, { messageId, model, costMicros: reserved }, {
    user: user * 1e6,
    project: project * 1e6,
    since: new Date(Date.now() - DAY),
  });
  /** @type {Usage | undefined} */
  let usage;
  try {
    const result = await generate({ system: SYSTEM, tools: TOOLS, messages, ...options, onUsage: (value) => (usage = value) });
    if (!usage) throw new DomainError("AI_INVALID_OUTPUT");
    await settleUsage(usageId, { ...usage, costMicros: costOf(model, usage), estimated: false });
    const { inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens } = usage;
    return { ...result, tokens: inputTokens + cacheReadTokens + cacheWriteTokens + outputTokens };
  } catch (error) {
    // Interrompida no meio, a API cobra o que já gerou sem dizer quanto: fica a
    // estimativa. Se nem começou, não houve cobrança.
    const timedOut = error instanceof DomainError && error.code === "AI_TIMEOUT";
    const started = usage !== undefined || timedOut || error instanceof CanceledError;
    await settleUsage(usageId, { ...usage, costMicros: started ? Math.max(reserved, usage ? costOf(model, usage) : 0) : 0, estimated: true });
    throw error;
  }
}

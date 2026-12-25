import { DomainError } from "#src/domain/errors.js";
import { db } from "#src/lib/db.js";

/** @typedef {{ projectId: string, userId: string }} Scope */
/** @typedef {import("#src/services/ai/client.js").Turn} Turn */
/** @typedef {import("#src/services/ai/config.js").Usage} Usage */
/**
 * @typedef {object} ConversationState o que a IA já recebeu
 * @property {string} [context] resumo do contexto enviado por último
 * @property {Record<string, number>} [diagrams] revisão enviada de cada diagrama
 * @property {{ toolUseId: string, suggestionId?: string, content?: string }[]} [pending] ferramentas que esperam a decisão da pessoa
 * @property {number} [tokens] tamanho da conversa na última chamada
 */

/** A conversa é de quem a começou, enquanto participar do projeto. @param {Scope} scope */
const owned = ({ projectId, userId }) => ({ projectId, userId, project: { members: { some: { userId } } } });

/** @param {Scope} scope */
export const listConversationsOf = (scope) =>
  db().conversation.findMany({
    where: owned(scope),
    select: { id: true, title: true, updatedAt: true },
    orderBy: { updatedAt: "desc" },
    take: 50,
  });

/** @param {Scope} scope @param {string} id */
export const findConversation = (scope, id) =>
  db().conversation.findFirst({
    where: { id, ...owned(scope) },
    select: {
      id: true,
      title: true,
      busyUntil: true,
      messages: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          request: true,
          reply: true,
          status: true,
          errorCode: true,
          suggestion: { select: { id: true, name: true, type: true, diagramId: true, status: true } },
        },
      },
    },
  });

/** @param {Scope} scope @param {string} id */
export async function findConversationState(scope, id) {
  const row = await db().conversation.findFirst({ where: { id, ...owned(scope) }, select: { state: true } });
  return row && /** @type {ConversationState} */ (row.state);
}

/** @param {Scope} scope @param {string} id */
export const removeConversation = async (scope, id) =>
  (await db().conversation.deleteMany({ where: { id, ...owned(scope) } })).count > 0;

/** @param {Scope} scope @param {string} title */
export const insertConversation = async ({ projectId, userId }, title) =>
  (await db().conversation.create({ data: { projectId, userId, title }, select: { id: true } })).id;

/**
 * Reserva a conversa para uma resposta e devolve o que já foi trocado.
 * @param {Scope} scope @param {string} conversationId @param {{ request: string, contract: string, until: Date }} message
 */
export const beginReply = (scope, conversationId, { request, contract, until }) =>
  db().$transaction(async (tx) => {
    const { count } = await tx.conversation.updateMany({
      where: { id: conversationId, ...owned(scope), OR: [{ busyUntil: null }, { busyUntil: { lt: new Date() } }] },
      data: { busyUntil: until },
    });
    const conversation = await tx.conversation.findFirst({
      where: { id: conversationId, ...owned(scope) },
      select: { state: true, messages: { orderBy: { createdAt: "asc" }, select: { turns: true, contract: true } } },
    });
    if (!conversation) throw new DomainError("CONVERSATION_NOT_FOUND");
    if (count === 0) throw new DomainError("AI_CONVERSATION_BUSY");
    const { id: messageId } = await tx.chatMessage.create({
      data: { projectId: scope.projectId, conversationId, request, contract },
      select: { id: true },
    });
    return {
      messageId,
      state: /** @type {ConversationState} */ (conversation.state),
      history: conversation.messages.map(({ turns, contract }) => ({
        turns: /** @type {Turn[]} */ (/** @type {unknown} */ (turns)),
        contract,
      })),
    };
  });

/**
 * Encerra a resposta e libera a conversa.
 * @param {string} conversationId @param {string} messageId
 * @param {{ status: "DONE" | "CANCELED" | "FAILED", reply: string, errorCode: string | null, turns: Turn[], state?: ConversationState }} result
 */
export async function finishReply(conversationId, messageId, { state, turns, ...result }) {
  // `updateMany` porque a conversa pode ter sido excluída enquanto a IA respondia.
  await db().$transaction([
    db().chatMessage.updateMany({ where: { id: messageId }, data: { ...result, turns: /** @type {any} */ (turns) } }),
    db().conversation.updateMany({ where: { id: conversationId }, data: { busyUntil: null, ...(state && { state }) } }),
  ]);
}

/** @param {Scope} scope @param {string[]} ids */
export async function suggestionStatuses({ projectId }, ids) {
  const rows = await db().suggestion.findMany({ where: { projectId, id: { in: ids } }, select: { id: true, status: true } });
  return new Map(rows.map(({ id, status }) => [id, status]));
}

/**
 * Registra a chamada pela estimativa antes de fazê-la, se couber nos limites. A
 * trava impede que pedidos simultâneos passem juntos pela mesma folga.
 * @param {Scope} scope @param {{ messageId: string, model: string, costMicros: number }} call
 * @param {{ user: number, project: number, since: Date }} limits em milionésimos de dólar
 */
export const reserveUsage = ({ projectId, userId }, { messageId, ...call }, limits) =>
  db().$transaction(async (tx) => {
    for (const id of [projectId, userId]) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0))`;
    /** @param {{ projectId: string } | { userId: string }} where */
    const spent = async (where) => {
      const { _sum } = await tx.aiUsage.aggregate({ where: { ...where, createdAt: { gte: limits.since } }, _sum: { costMicros: true } });
      return _sum.costMicros ?? 0;
    };
    if ((await spent({ userId })) + call.costMicros > limits.user) throw new DomainError("AI_LIMIT_USER");
    if ((await spent({ projectId })) + call.costMicros > limits.project) throw new DomainError("AI_LIMIT_PROJECT");
    return (await tx.aiUsage.create({ data: { ...call, projectId, userId, messageId }, select: { id: true } })).id;
  });

/** Troca a estimativa pelo consumo real. @param {string} id @param {Partial<Usage> & { costMicros: number, estimated: boolean }} data */
export const settleUsage = (id, data) => db().aiUsage.update({ where: { id }, data });

import { DomainError } from "#src/domain/errors.js";
import { db } from "#src/lib/db.js";

/** Toda consulta exige o projeto e quem pede, mesmo depois da autorização. */

/** @typedef {import("#src/domain/diagrams/schema.js").Diagram} Diagram */
/** @typedef {{ projectId: string, diagramId: string, userId: string }} Scope */
/** @typedef {import("#src/generated/prisma/client.ts").VersionReason} VersionReason */
/** @typedef {import("#src/domain/diagrams/schema.js").Operation} Operation */
/** @typedef {{ suggestionId: string, status: "ACCEPTED" | "PARTIAL" | "REJECTED" }} Decision */

const AUTO_VERSIONS_KEPT = 50;

const summaryFields = /** @type {const} */ ({
  id: true,
  projectId: true,
  name: true,
  type: true,
  revision: true,
  createdAt: true,
  updatedAt: true,
});
const versionFields = /** @type {const} */ ({
  id: true,
  reason: true,
  name: true,
  revision: true,
  createdAt: true,
  author: { select: { name: true } },
});

/** @param {string} userId */
const memberOf = (userId) => ({ members: { some: { userId } } });
/** @param {Scope} scope */
const scoped = ({ projectId, diagramId, userId }) => ({ id: diagramId, projectId, project: memberOf(userId) });

/** Todos os diagramas que a pessoa alcança, para a navegação. @param {string} userId */
export const listDiagramNamesOf = (userId) =>
  db().diagram.findMany({
    where: { project: { ...memberOf(userId), archivedAt: null } },
    select: { id: true, projectId: true, name: true, type: true },
    orderBy: { createdAt: "asc" },
  });

/** @param {string} projectId @param {string} userId */
export const listDiagramsFor = (projectId, userId) =>
  db().diagram.findMany({
    where: { projectId, project: memberOf(userId) },
    select: summaryFields,
    orderBy: { updatedAt: "desc" },
  });

/** @param {Scope} scope */
export const findDiagramSummary = (scope) => db().diagram.findFirst({ where: scoped(scope), select: summaryFields });

/** @param {Scope} scope */
export async function findDiagram(scope) {
  const row = await db().diagram.findFirst({
    where: scoped(scope),
    select: { ...summaryFields, content: true, lastSaveId: true },
  });
  return row && { ...row, content: /** @type {Diagram} */ (/** @type {unknown} */ (row.content)) };
}

/**
 * @param {string} projectId @param {string} userId
 * @param {{ name: string, type: string, content: Diagram }} data
 * @param {Decision} [decision] encerra a proposta que deu origem ao diagrama
 */
export const insertDiagram = (projectId, userId, data, decision) =>
  db().$transaction(async (tx) => {
    if (decision) await decide(tx, { projectId, userId }, decision);
    const diagram = await tx.diagram.create({ data: { ...data, projectId }, select: summaryFields });
    // A conversa que gerou a proposta passa a apontar para o diagrama.
    if (decision) await tx.suggestion.update({ where: { id: decision.suggestionId }, data: { diagramId: diagram.id } });
    await tx.activityEvent.create({
      data: { projectId, actorId: userId, type: "diagram.created", data: { name: data.name } },
    });
    return diagram;
  });

/** @param {Scope} scope @param {string} from @param {string} to */
export const renameDiagramRow = (scope, from, to) =>
  db().$transaction([
    db().diagram.update({ where: scoped(scope), data: { name: to } }),
    db().activityEvent.create({
      data: { projectId: scope.projectId, actorId: scope.userId, type: "diagram.renamed", data: { from, to } },
    }),
  ]);

/** @param {Scope} scope @param {string} name */
export const removeDiagram = (scope, name) =>
  db().$transaction([
    db().diagram.delete({ where: scoped(scope) }),
    db().activityEvent.create({
      data: { projectId: scope.projectId, actorId: scope.userId, type: "diagram.deleted", data: { name } },
    }),
  ]);

/**
 * Troca o conteúdo se a revisão ainda for a lida. Devolve `false` em conflito.
 * `snapshot` guarda o conteúdo anterior como versão, na mesma transação.
 * @param {Scope} scope
 * `decision` encerra a proposta junto com a gravação.
 * @param {{ revision: number, content: Diagram, saveId?: string, snapshot?: { reason: VersionReason, content: Diagram }, event?: string, decision?: Decision }} change
 */
export const replaceContent = (scope, { revision, content, saveId, snapshot, event, decision }) =>
  db().$transaction(async (tx) => {
    if (decision) await decide(tx, scope, decision);
    const { count } = await tx.diagram.updateMany({
      where: { ...scoped(scope), revision },
      data: { content, revision: revision + 1, lastSaveId: saveId ?? null },
    });
    if (count === 0) return false;
    if (snapshot) {
      await tx.diagramVersion.create({ data: { ...versionOwner(scope), ...snapshot, revision } });
      if (snapshot.reason === "AUTO") await pruneAutoVersions(tx, scope.diagramId);
    }
    if (event) {
      const diagram = await tx.diagram.findUniqueOrThrow({ where: { id: scope.diagramId }, select: { name: true } });
      await tx.activityEvent.create({
        data: { projectId: scope.projectId, actorId: scope.userId, type: event, data: diagram },
      });
    }
    return true;
  });

/** @param {Scope} scope */
const versionOwner = ({ projectId, diagramId, userId }) => ({ projectId, diagramId, authorId: userId });

/** @param {import("#src/generated/prisma/client.ts").Prisma.TransactionClient} tx @param {string} diagramId */
async function pruneAutoVersions(tx, diagramId) {
  const old = await tx.diagramVersion.findMany({
    where: { diagramId, reason: "AUTO" },
    orderBy: { createdAt: "desc" },
    skip: AUTO_VERSIONS_KEPT,
    select: { id: true },
  });
  if (old.length) await tx.diagramVersion.deleteMany({ where: { id: { in: old.map(({ id }) => id) } } });
}

/** @param {Scope} scope @param {{ name: string, revision: number, content: Diagram }} data */
export const insertVersion = (scope, data) =>
  db().diagramVersion.create({ data: { ...versionOwner(scope), ...data, reason: "MANUAL" }, select: versionFields });

/** @param {Scope} scope */
export const listVersionsFor = (scope) =>
  db().diagramVersion.findMany({
    where: { diagram: scoped(scope) },
    select: versionFields,
    orderBy: { createdAt: "desc" },
    take: 100,
  });

/** @param {Scope} scope */
export const findLastVersion = (scope) =>
  db().diagramVersion.findFirst({
    where: { diagram: scoped(scope) },
    select: { createdAt: true },
    orderBy: { createdAt: "desc" },
  });

/** @param {Scope} scope @param {string} versionId */
export async function findVersion(scope, versionId) {
  const row = await db().diagramVersion.findFirst({
    where: { id: versionId, diagram: scoped(scope) },
    select: { ...versionFields, content: true },
  });
  return row && { ...row, content: /** @type {Diagram} */ (/** @type {unknown} */ (row.content)) };
}

const suggestionFields = /** @type {const} */ ({
  id: true,
  diagramId: true,
  name: true,
  type: true,
  summary: true,
  operations: true,
  status: true,
  createdAt: true,
});

/**
 * Só uma decisão vale. A segunda pessoa a decidir recebe um conflito.
 * @param {import("#src/generated/prisma/client.ts").Prisma.TransactionClient} tx
 * @param {{ projectId: string, userId: string }} scope @param {Decision} decision
 */
async function decide(tx, { projectId, userId }, { suggestionId, status }) {
  const { count } = await tx.suggestion.updateMany({
    where: { id: suggestionId, projectId, project: memberOf(userId), status: "PENDING" },
    data: { status, decidedAt: new Date() },
  });
  if (count === 0) throw new DomainError("SUGGESTION_DECIDED");
}

/** @param {{ projectId: string, userId: string }} scope @param {string} suggestionId */
export const rejectSuggestionRow = (scope, suggestionId) =>
  db().$transaction((tx) => decide(tx, scope, { suggestionId, status: "REJECTED" }));

/**
 * @param {{ projectId: string, userId: string }} scope
 * @param {{ messageId: string | null, diagramId: string | null, name: string, type: string, summary: string, operations: Operation[] }} data
 */
export const insertSuggestion = async ({ projectId, userId }, data) =>
  (await db().suggestion.create({ data: { ...data, origin: data.messageId ? "CHAT" : "MCP", projectId, authorId: userId }, select: { id: true } })).id;

/** @param {{ projectId: string, userId: string }} scope @param {string} suggestionId */
export async function findSuggestion({ projectId, userId }, suggestionId) {
  const row = await db().suggestion.findFirst({
    where: { id: suggestionId, projectId, project: memberOf(userId) },
    select: suggestionFields,
  });
  return row && { ...row, operations: /** @type {Operation[]} */ (/** @type {unknown} */ (row.operations)) };
}

/**
 * Propostas enviadas pelo Claude de alguém. As do chat aparecem na própria conversa.
 * @param {{ projectId: string, userId: string }} scope
 */
export const listPendingSuggestions = ({ projectId, userId }) =>
  db().suggestion.findMany({
    where: { projectId, project: memberOf(userId), status: "PENDING", origin: "MCP" },
    select: { id: true, name: true, type: true, summary: true, diagramId: true, createdAt: true, author: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

import { db } from "#src/lib/db.js";
import { Prisma } from "#src/generated/prisma/client.ts";

/** @typedef {{ projectId: string, userId: string }} Scope */
/** @typedef {import("#src/domain/documents/split.js").Passage} Passage */
/** @typedef {import("#src/domain/documents/document.js").DocumentType} DocumentType */
/** @typedef {import("#src/domain/documents/document.js").DocumentFailure} DocumentFailure */

/** @param {Scope} scope */
const inProject = ({ projectId, userId }) => ({ projectId, project: { members: { some: { userId } } } });
const fields = /** @type {const} */ ({
  id: true,
  name: true,
  description: true,
  fileName: true,
  type: true,
  size: true,
  status: true,
  failure: true,
  startedAt: true,
  createdAt: true,
});
const passageFields = /** @type {const} */ ({ position: true, page: true, section: true, text: true });

/** @param {Scope} scope */
export const listDocumentsOf = (scope) =>
  db().projectDocument.findMany({ where: inProject(scope), select: fields, orderBy: { createdAt: "desc" } });

/** @param {Scope} scope */
export const countDocuments = (scope) => db().projectDocument.count({ where: inProject(scope) });

/** @param {Scope} scope @param {string} id */
export const findDocument = (scope, id) =>
  db().projectDocument.findFirst({ where: { id, ...inProject(scope) }, select: { ...fields, author: { select: { name: true } } } });

/** @param {Scope} scope @param {string} id */
export const findFile = (scope, id) =>
  db().projectDocument.findFirst({ where: { id, ...inProject(scope) }, select: { fileName: true, type: true, file: { select: { bytes: true } } } });

/** @param {Scope} scope @param {{ name: string, description: string, fileName: string, type: DocumentType, bytes: Uint8Array<ArrayBuffer> }} data */
export async function insertDocument({ projectId, userId }, { bytes, ...data }) {
  const [document] = await db().$transaction([
    db().projectDocument.create({
      data: { ...data, size: bytes.byteLength, projectId, authorId: userId, file: { create: { bytes } } },
      select: fields,
    }),
    db().activityEvent.create({ data: { projectId, actorId: userId, type: "document.added", data: { name: data.name } } }),
  ]);
  return document;
}

/** @param {Scope} scope @param {string} id @param {{ name: string, description: string }} data */
export const updateDocumentData = async (scope, id, data) =>
  (await db().projectDocument.updateMany({ where: { id, ...inProject(scope) }, data })).count > 0;

/** @param {Scope} scope @param {string} id */
export const removeDocument = (scope, id) =>
  db().$transaction(async (tx) => {
    const document = await tx.projectDocument.findFirst({ where: { id, ...inProject(scope) }, select: { name: true } });
    if (!document || (await tx.projectDocument.deleteMany({ where: { id } })).count === 0) return false;
    await tx.activityEvent.create({
      data: { projectId: scope.projectId, actorId: scope.userId, type: "document.deleted", data: { name: document.name } },
    });
    return true;
  });

/** Começa outra tentativa. @param {Scope} scope @param {string} id @param {Date} seen início da tentativa que falhou */
export const restartDocument = async (scope, id, seen) =>
  (await db().projectDocument.updateMany({
    where: { id, startedAt: seen, status: { not: "READY" }, ...inProject(scope) },
    data: { status: "PROCESSING", failure: null, startedAt: new Date() },
  })).count > 0;

/** Usada pelo processamento, que roda depois da autorização e sem ninguém pedindo. @param {string} id */
export const findPending = (id) =>
  db().projectDocument.findFirst({
    where: { id, status: "PROCESSING" },
    select: { id: true, projectId: true, type: true, startedAt: true, file: { select: { bytes: true } } },
  });

/**
 * Grava o resultado, se a tentativa ainda for a atual.
 * @param {{ id: string, projectId: string, startedAt: Date }} document
 * @param {{ failure: DocumentFailure } | { passages: Passage[] }} result
 */
export const finishDocument = ({ id, projectId, startedAt }, result) =>
  db().$transaction(async (tx) => {
    const failure = "failure" in result ? result.failure : null;
    const { count } = await tx.projectDocument.updateMany({
      where: { id, status: "PROCESSING", startedAt },
      data: { status: failure ? "FAILED" : "READY", failure },
    });
    if (count === 0 || !("passages" in result)) return;
    await tx.documentChunk.createMany({
      data: result.passages.map((passage, i) => ({ ...passage, documentId: id, projectId, position: i + 1 })),
    });
  });

/** @param {Scope} scope @param {string} documentId @param {{ from?: number, take?: number }} [range] */
export const listPassages = ({ projectId, userId }, documentId, { from = 1, take } = {}) =>
  db().documentChunk.findMany({
    where: { documentId, position: { gte: from }, document: { ...inProject({ projectId, userId }) } },
    select: passageFields,
    orderBy: { position: "asc" },
    take,
  });

/** @param {Scope} scope @param {{ suffix: string, position: number }[]} refs */
export async function findPassages({ projectId, userId }, refs) {
  if (refs.length === 0) return [];
  const pairs = Prisma.join(refs.map(({ suffix, position }) => Prisma.sql`(${suffix}, ${position}::int)`));
  return /** @type {Promise<{ documentId: string, position: number, name: string, page: number | null, section: string | null }[]>} */ (
    db().$queryRaw`
      SELECT c."documentId", c.position, d.name, c.page, c.section
      FROM document_chunk c
      JOIN project_document d ON d.id = c."documentId"
      JOIN project_member m ON m."projectId" = d."projectId" AND m."userId" = ${userId}::uuid
      WHERE d."projectId" = ${projectId}::uuid AND (right(d.id::text, 8), c.position) IN (${pairs})`
  );
}

/**
 * Busca textual em português. Um trecho com qualquer palavra do pedido serve, e
 * os que cobrem mais palavras vêm antes.
 * @param {Scope} scope @param {string} query @param {{ documentId: string | null, take: number }} options
 */
export const searchPassages = ({ projectId, userId }, query, { documentId, take }) =>
  /** @type {Promise<{ documentId: string, position: number, name: string, page: number | null, section: string | null, text: string, excerpt: string }[]>} */ (
    db().$queryRaw`
      WITH request AS (
        SELECT string_agg(quote_literal(lexeme), ' | ')::tsquery AS words
        FROM unnest(document_search(${query}))
      ), found AS (
        SELECT c."documentId", c.position, c.page, c.section, c.text, d.name, r.words,
          (SELECT count(*) FROM unnest(document_search(${query})) w
            WHERE c.search @@ quote_literal(w.lexeme)::tsquery) AS covered,
          ts_rank(c.search, r.words, 1) AS rank
        FROM request r
        JOIN document_chunk c ON c.search @@ r.words
        JOIN project_document d ON d.id = c."documentId" AND d.status = 'READY'
        JOIN project_member m ON m."projectId" = d."projectId" AND m."userId" = ${userId}::uuid
        WHERE c."projectId" = ${projectId}::uuid AND (${documentId}::uuid IS NULL OR c."documentId" = ${documentId}::uuid)
        ORDER BY covered DESC, rank DESC, c."documentId", c.position
        LIMIT ${take}
      )
      SELECT "documentId", position, name, page, section, text,
        ts_headline('portuguese', text, words, 'StartSel=' || chr(2) || ', StopSel=' || chr(3) || ', MaxWords=32, MinWords=16') AS excerpt
      FROM found ORDER BY covered DESC, rank DESC, "documentId", position`
  );

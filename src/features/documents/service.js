import { z } from "zod";
import {
  countDocuments,
  findDocument,
  findFile,
  findPassages,
  findPending,
  finishDocument,
  insertDocument,
  listDocumentsOf,
  listPassages,
  removeDocument,
  restartDocument,
  searchPassages,
  updateDocumentData,
} from "./repository.js";
import {
  DOCUMENTS_MAX,
  DOCUMENT_BYTES_MAX,
  DOCUMENT_TEXT_MAX,
  contentMatches,
  currentStatus,
  documentSchema,
  refOf,
  typeOfFile,
} from "#src/domain/documents/document.js";
import { splitDocument } from "#src/domain/documents/split.js";
import { DomainError } from "#src/domain/errors.js";
import { authorizeProject } from "#src/features/projects/service.js";
import { extractText } from "#src/services/document-processing/extract.js";

/** @typedef {import("#src/lib/auth.js").Actor} Actor */
/** @typedef {{ id: string, documentId: string }} DocumentRef projeto e documento, como nas rotas */

const RESULTS = 8;
/** Texto entregue à IA em cada leitura. */
const READ_CHARS = 12_000;

/** @param {Actor} actor @param {string} projectId @param {"project.view" | "document.manage"} action */
async function scopeFor(actor, projectId, action) {
  await authorizeProject(actor, projectId, action);
  return { projectId, userId: actor.userId };
}

/** @template {{ status: string, failure: string | null, startedAt: Date }} T @param {T} document */
const present = ({ startedAt, ...document }) => ({ ...document, ...currentStatus({ ...document, startedAt }, new Date()) });

/** @param {Actor} actor @param {string} projectId */
export const listDocuments = async (actor, projectId) =>
  (await listDocumentsOf(await scopeFor(actor, projectId, "project.view"))).map(present);

/** @param {Actor} actor @param {DocumentRef} ref @param {"project.view" | "document.manage"} [action] */
async function documentFor(actor, { id: projectId, documentId }, action = "project.view") {
  const scope = await scopeFor(actor, projectId, action);
  const document = z.uuid().safeParse(documentId).success ? await findDocument(scope, documentId) : null;
  if (!document) throw new DomainError("DOCUMENT_NOT_FOUND");
  return { scope, document };
}

/** @param {Actor} actor @param {DocumentRef} ref */
export async function getDocument(actor, ref) {
  const { scope, document } = await documentFor(actor, ref);
  return { ...present(document), passages: await listPassages(scope, document.id) };
}

/** @param {Actor} actor @param {DocumentRef} ref */
export async function getDocumentFile(actor, ref) {
  const { scope, document } = await documentFor(actor, ref);
  const found = await findFile(scope, document.id);
  if (!found?.file) throw new DomainError("DOCUMENT_NOT_FOUND");
  return { fileName: found.fileName, type: found.type, bytes: found.file.bytes };
}

/**
 * Guarda o arquivo. O texto é extraído depois, por `processDocument`.
 * @param {Actor} actor @param {string} projectId
 * @param {{ fileName: string, bytes: Uint8Array<ArrayBuffer>, details: unknown }} input
 */
export async function addDocument(actor, projectId, { fileName, bytes, details }) {
  const scope = await scopeFor(actor, projectId, "document.manage");
  const data = documentSchema.parse(details);
  if (bytes.byteLength === 0) throw new DomainError("DOCUMENT_EMPTY");
  if (bytes.byteLength > DOCUMENT_BYTES_MAX) throw new DomainError("DOCUMENT_TOO_LARGE");
  const type = typeOfFile(fileName);
  if (!type || !contentMatches(type, bytes)) throw new DomainError("DOCUMENT_TYPE");
  if ((await countDocuments(scope)) >= DOCUMENTS_MAX) throw new DomainError("DOCUMENTS_FULL");
  return present(await insertDocument(scope, { ...data, fileName: fileName.slice(-200), type, bytes }));
}

/** Extrai e divide o texto. Roda depois da resposta e nunca lança. @param {string} documentId */
export async function processDocument(documentId) {
  try {
    const document = await findPending(documentId);
    if (!document?.file) return;
    const extraction = await extractText(document.type, document.file.bytes);
    await finishDocument(document, "failure" in extraction ? extraction : resultOf(document.type, extraction.pages));
  } catch (error) {
    // Continua como “processando” até o prazo, e então a pessoa pode tentar de novo.
    console.error("[documentos] o processamento falhou", error);
  }
}

/** @param {import("#src/domain/documents/document.js").DocumentType} type @param {string[]} pages @returns {Parameters<typeof finishDocument>[1]} */
function resultOf(type, pages) {
  if (pages.reduce((total, page) => total + page.length, 0) > DOCUMENT_TEXT_MAX) return { failure: "TOO_LONG" };
  const passages = splitDocument(type, pages);
  // Um PDF digitalizado pode ter só números de página como texto.
  return passages.some(({ text }) => /\p{L}{2}/u.test(text)) ? { passages } : { failure: "NO_TEXT" };
}

/** Diz se começou outra tentativa. @param {Actor} actor @param {DocumentRef} ref */
export async function retryDocument(actor, ref) {
  const { scope, document } = await documentFor(actor, ref, "document.manage");
  return present(document).status === "FAILED" && restartDocument(scope, document.id, document.startedAt);
}

/** @param {Actor} actor @param {DocumentRef} ref @param {unknown} input */
export async function editDocument(actor, ref, input) {
  const { scope, document } = await documentFor(actor, ref, "document.manage");
  await updateDocumentData(scope, document.id, documentSchema.parse(input));
}

/** @param {Actor} actor @param {DocumentRef} ref */
export async function deleteDocument(actor, ref) {
  const { scope, document } = await documentFor(actor, ref, "document.manage");
  if (!(await removeDocument(scope, document.id))) throw new DomainError("DOCUMENT_NOT_FOUND");
}

/**
 * Trechos que respondem a um pedido. Quem usa não sabe como a busca é feita,
 * então ela pode passar a usar embeddings sem mudar o chat nem o MCP.
 * @param {Actor} actor @param {string} projectId @param {string} query @param {string} [documentId]
 */
export async function searchProjectKnowledge(actor, projectId, query, documentId) {
  const scope = documentId
    ? (await documentFor(actor, { id: projectId, documentId })).scope
    : await scopeFor(actor, projectId, "project.view");
  const words = query.replaceAll("\u0000", " ").trim().slice(0, 300);
  if (!words) return [];
  const found = await searchPassages(scope, words, { documentId: documentId ?? null, take: RESULTS });
  return found.map((passage) => ({ ...passage, ref: refOf(passage.documentId, passage.position) }));
}

/** Lê um documento em ordem, em partes. @param {Actor} actor @param {DocumentRef} ref @param {number} [from] */
export async function readPassages(actor, ref, from = 1) {
  const { scope, document } = await documentFor(actor, ref);
  const { status, failure } = present(document);
  if (status !== "READY") throw new DomainError("DOCUMENT_NOT_READY", { situacao: status, motivo: failure });
  const rows = await listPassages(scope, document.id, { from: Math.max(1, from), take: READ_CHARS / 100 });
  let size = 0;
  const passages = rows.filter(({ text }, i) => (size += text.length) <= READ_CHARS || i === 0);
  const last = passages.at(-1)?.position;
  const more = last !== undefined && (await listPassages(scope, document.id, { from: last + 1, take: 1 })).length > 0;
  return {
    name: document.name,
    passages: passages.map((passage) => ({ ...passage, documentId: document.id, ref: refOf(document.id, passage.position) })),
    next: more ? last + 1 : null,
  };
}

/**
 * Confere as referências de uma resposta. As que não existem ficam de fora.
 * @param {Actor} actor @param {string} projectId @param {string[]} refs
 * @returns {Promise<import("#src/domain/documents/document.js").SourceView[]>}
 */
export async function resolveSources(actor, projectId, refs) {
  const scope = await scopeFor(actor, projectId, "project.view");
  const parsed = refs.slice(0, 500).map((ref) => ({ suffix: ref.slice(0, 8), position: Number(ref.slice(9)) }));
  return (await findPassages(scope, parsed)).map((passage) => ({ ...passage, ref: refOf(passage.documentId, passage.position) }));
}

import { z } from "zod";

/** A Vercel recusa pedidos e respostas acima de 4,5 MB. */
export const DOCUMENT_BYTES_MAX = 4 * 1024 * 1024;
export const DOCUMENTS_MAX = 50;
/** Cerca de 400 páginas cheias. */
export const DOCUMENT_TEXT_MAX = 1_000_000;
/** Depois disso, o servidor parou no meio e a pessoa pode tentar de novo. */
const PROCESSING_MAX_MS = 10 * 60 * 1000;

/** @typedef {"PDF" | "TXT" | "MARKDOWN"} DocumentType */
/** @typedef {"NO_TEXT" | "PROTECTED" | "UNREADABLE" | "TOO_LONG" | "TIMEOUT" | "INTERRUPTED"} DocumentFailure */

/** @type {Record<string, DocumentType>} */
const EXTENSIONS = { pdf: "PDF", txt: "TXT", md: "MARKDOWN", markdown: "MARKDOWN" };
export const DOCUMENT_ACCEPT = Object.keys(EXTENSIONS).map((extension) => `.${extension}`).join(",");

/** @param {string} fileName @returns {DocumentType | null} */
export const typeOfFile = (fileName) => EXTENSIONS[fileName.toLowerCase().match(/\.([a-z]+)$/)?.[1] ?? ""] ?? null;

/** O conteúdo confirma a extensão? @param {DocumentType} type @param {Uint8Array} bytes */
export function contentMatches(type, bytes) {
  const start = String.fromCharCode(...bytes.subarray(0, 1024));
  // O padrão aceita alguns bytes antes do cabeçalho do PDF.
  if (type === "PDF") return start.includes("%PDF-");
  return !start.startsWith("%PDF-") && !bytes.includes(0);
}

const description = z.string().transform((value) => value.trim()).pipe(z.string().max(500, "DESCRIPTION_TOO_LONG"));
export const documentSchema = z.strictObject({
  name: z.string().transform((value) => value.trim()).pipe(z.string().min(1, "NAME_REQUIRED").max(80, "NAME_TOO_LONG")),
  description,
});

/** @param {{ status: string, failure: string | null, startedAt: Date }} document @param {Date} now */
export const currentStatus = ({ status, failure, startedAt }, now) =>
  status === "PROCESSING" && now.getTime() - startedAt.getTime() > PROCESSING_MAX_MS
    ? { status: "FAILED", failure: "INTERRUPTED" }
    : { status, failure };

/**
 * Referência a um trecho, curta para a IA copiar sem errar: o fim do id do
 * documento e a posição do trecho.
 * @param {string} documentId @param {number} position
 */
export const refOf = (documentId, position) => `${documentId.slice(-8)}-${position}`;

/** Marca que a IA escreve depois de uma afirmação, como `[[1a2b3c4d-7]]`. */
export const REF_PATTERN = /\[\[([0-9a-f]{8}-\d{1,5})\]\]/g;

/** @param {string} text */
export const refsIn = (text) => [...new Set([...text.matchAll(REF_PATTERN)].map(([, ref]) => ref))];

/**
 * @typedef {object} SourceView trecho citado em uma resposta
 * @property {string} ref
 * @property {string} documentId
 * @property {number} position
 * @property {string} name
 * @property {number | null} page
 * @property {string | null} section
 */

/** Endereço que abre o documento no trecho. @param {string} projectId @param {{ documentId: string, position: number }} passage */
export const passagePath = (projectId, { documentId, position }) =>
  `/projetos/${projectId}/documentos/${documentId}?trecho=${position}#trecho-${position}`;

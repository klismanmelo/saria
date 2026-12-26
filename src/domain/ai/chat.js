import { z } from "zod";

export const REQUEST_MAX = 4000;

export const chatRequestSchema = z.strictObject({
  /** Vazio começa uma conversa. */
  conversationId: z.uuid().nullable().default(null),
  text: z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(1, "TEXT_REQUIRED").max(REQUEST_MAX, "REQUEST_TOO_LONG")),
  /** Diagrama aberto na tela e o que está selecionado nele. */
  diagramId: z.uuid().nullable().default(null),
  selection: z.array(z.string().max(64)).max(200).default([]),
});

/**
 * Eventos enviados ao navegador durante a resposta, um JSON por linha.
 * @typedef {{ type: "started", conversationId: string, messageId: string }
 *   | { type: "activity", value: "thinking" | "reading" | "consulting" | "simulating" | "proposing" | "fixing" }
 *   | { type: "text", delta: string }
 *   | { type: "finished", status: "DONE" | "CANCELED" | "FAILED", errorCode: string | null, sources: import("#src/domain/documents/document.js").SourceView[], suggestion: SuggestionView | null }} ChatEvent
 */
/** @typedef {{ id: string, name: string, type: string, diagramId: string | null, status: string }} SuggestionView */

/** Começo do primeiro pedido, usado como título da conversa. @param {string} text */
export const titleOf = (text) => {
  const line = text.replace(/\s+/g, " ");
  return line.length > 60 ? `${line.slice(0, 59).trimEnd()}…` : line;
};

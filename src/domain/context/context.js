import { z } from "zod";

export const CONTEXT_KINDS = /** @type {const} */ (["REQUIREMENT", "QUALITY", "RULE", "PROCESS", "CONSTRAINT", "DECISION", "NOTE"]);
export const CONTEXT_TEXT_MAX = 600;
/** Todos os itens vão para a IA, então o total precisa caber no pedido. */
export const CONTEXT_ITEMS_MAX = 50;

export const contextItemSchema = z.strictObject({
  kind: z.enum(CONTEXT_KINDS),
  text: z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(1, "TEXT_REQUIRED").max(CONTEXT_TEXT_MAX, "TEXT_TOO_LONG")),
});

/** @typedef {z.output<typeof contextItemSchema>} ContextItem */

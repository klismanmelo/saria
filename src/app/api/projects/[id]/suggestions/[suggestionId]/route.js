import { decideSuggestion, getSuggestion } from "#src/features/diagrams/service.js";
import { authenticatedRoute, readJson } from "#src/lib/http.js";

/** @typedef {{ actor: import("#src/lib/auth.js").Actor, params: { id: string, suggestionId: string }, request: Request }} Context */

export const GET = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params }) => Response.json({ suggestion: await getSuggestion(actor, params) }),
);

/** Aceita, inteira ou em parte, ou recusa. */
export const POST = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params, request }) => Response.json(await decideSuggestion(actor, params, await readJson(request))),
);

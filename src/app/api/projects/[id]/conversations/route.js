import { listConversations } from "#src/features/ai/service.js";
import { authenticatedRoute } from "#src/lib/http.js";

/** @typedef {{ actor: import("#src/lib/auth.js").Actor, params: { id: string } }} Context */

export const GET = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params }) => Response.json({ conversations: await listConversations(actor, params.id) }),
);

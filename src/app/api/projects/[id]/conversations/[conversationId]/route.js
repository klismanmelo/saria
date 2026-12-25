import { deleteConversation, getConversation } from "#src/features/ai/service.js";
import { authenticatedRoute } from "#src/lib/http.js";

/** @typedef {{ actor: import("#src/lib/auth.js").Actor, params: { id: string, conversationId: string } }} Context */

export const GET = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params }) => Response.json({ conversation: await getConversation(actor, params) }),
);

export const DELETE = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params }) => {
    await deleteConversation(actor, params);
    return new Response(null, { status: 204 });
  },
);

import { addContext, listContext } from "#src/features/context/service.js";
import { authenticatedRoute, readJson } from "#src/lib/http.js";

/** @typedef {{ actor: import("#src/lib/auth.js").Actor, params: { id: string }, request: Request }} Context */

export const GET = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params }) => Response.json({ items: await listContext(actor, params.id) }),
);

export const POST = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params, request }) =>
    Response.json({ item: await addContext(actor, params.id, await readJson(request)) }, { status: 201 }),
);

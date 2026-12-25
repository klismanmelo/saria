import { createDiagram, listDiagrams } from "#src/features/diagrams/service.js";
import { authenticatedRoute, readJson } from "#src/lib/http.js";

/** @typedef {{ actor: import("#src/lib/auth.js").Actor, params: { id: string }, request: Request }} Context */

export const GET = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params }) => Response.json({ diagrams: await listDiagrams(actor, params.id) }),
);

export const POST = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params, request }) =>
    Response.json({ diagram: await createDiagram(actor, params.id, await readJson(request)) }, { status: 201 }),
);

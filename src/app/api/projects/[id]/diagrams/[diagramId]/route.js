import { deleteDiagram, getDiagram, renameDiagram, saveDiagram } from "#src/features/diagrams/service.js";
import { authenticatedRoute, readJson } from "#src/lib/http.js";

/** @typedef {{ actor: import("#src/lib/auth.js").Actor, params: { id: string, diagramId: string }, request: Request }} Context */

export const GET = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params }) => Response.json({ diagram: await getDiagram(actor, params) }),
);

export const PATCH = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params, request }) =>
    Response.json({ diagram: await renameDiagram(actor, params, await readJson(request)) }),
);

/** Grava uma lista de operações sobre a revisão lida. */
export const POST = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params, request }) => Response.json(await saveDiagram(actor, params, await readJson(request))),
);

export const DELETE = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params }) => {
    await deleteDiagram(actor, params);
    return new Response(null, { status: 204 });
  },
);

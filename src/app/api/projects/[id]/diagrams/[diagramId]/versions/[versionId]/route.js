import { getVersion, restoreVersion } from "#src/features/diagrams/service.js";
import { authenticatedRoute, readJson } from "#src/lib/http.js";

/** @typedef {{ actor: import("#src/lib/auth.js").Actor, params: { id: string, diagramId: string, versionId: string }, request: Request }} Context */

export const GET = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params }) => Response.json({ version: await getVersion(actor, params) }),
);

/** Restaura esta versão. */
export const POST = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params, request }) => {
    await restoreVersion(actor, params, await readJson(request));
    return new Response(null, { status: 204 });
  },
);

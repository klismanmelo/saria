import { createVersion, listVersions } from "#src/features/diagrams/service.js";
import { authenticatedRoute, readJson } from "#src/lib/http.js";

/** @typedef {{ actor: import("#src/lib/auth.js").Actor, params: { id: string, diagramId: string }, request: Request }} Context */

export const GET = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params }) => Response.json({ versions: await listVersions(actor, params) }),
);

export const POST = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params, request }) =>
    Response.json({ version: await createVersion(actor, params, await readJson(request)) }, { status: 201 }),
);

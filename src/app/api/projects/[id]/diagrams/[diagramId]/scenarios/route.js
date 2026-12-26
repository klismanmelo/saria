import { saveScenario } from "#src/features/simulation/service.js";
import { authenticatedRoute, readJson } from "#src/lib/http.js";

/** @typedef {{ actor: import("#src/lib/auth.js").Actor, params: { id: string, diagramId: string }, request: Request }} Context */

export const POST = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params, request }) =>
    Response.json({ scenario: await saveScenario(actor, params, await readJson(request)) }, { status: 201 }),
);

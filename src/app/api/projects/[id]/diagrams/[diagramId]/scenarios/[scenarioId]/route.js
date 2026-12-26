import { deleteScenario } from "#src/features/simulation/service.js";
import { authenticatedRoute } from "#src/lib/http.js";

/** @typedef {{ actor: import("#src/lib/auth.js").Actor, params: { id: string, diagramId: string, scenarioId: string } }} Context */

export const DELETE = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params }) => {
    await deleteScenario(actor, params);
    return new Response(null, { status: 204 });
  },
);

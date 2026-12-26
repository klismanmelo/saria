import { getExecution } from "#src/features/simulation/service.js";
import { authenticatedRoute } from "#src/lib/http.js";

/** @typedef {{ actor: import("#src/lib/auth.js").Actor, params: { id: string, diagramId: string, executionId: string } }} Context */

export const GET = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params }) => Response.json({ execution: await getExecution(actor, params) }),
);

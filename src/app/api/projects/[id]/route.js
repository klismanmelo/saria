import { deleteProject, getProject, updateProject } from "#src/features/projects/service.js";
import { authenticatedRoute, readJson } from "#src/lib/http.js";

/** @typedef {{ id: string }} Params */

export const GET = authenticatedRoute(
  /** @param {{ actor: import("#src/lib/auth.js").Actor, params: Params }} context */
  async ({ actor, params }) => Response.json({ project: await getProject(actor, params.id) }),
);

export const PATCH = authenticatedRoute(
  /** @param {{ actor: import("#src/lib/auth.js").Actor, params: Params, request: Request }} context */
  async ({ actor, params, request }) =>
    Response.json({ project: await updateProject(actor, params.id, await readJson(request)) }),
);

export const DELETE = authenticatedRoute(
  /** @param {{ actor: import("#src/lib/auth.js").Actor, params: Params, request: Request }} context */
  async ({ actor, params, request }) => {
    await deleteProject(actor, params.id, await readJson(request));
    return new Response(null, { status: 204 });
  },
);

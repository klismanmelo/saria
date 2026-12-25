import { createProject, listProjects } from "#src/features/projects/service.js";
import { authenticatedRoute, readJson } from "#src/lib/http.js";

export const GET = authenticatedRoute(async ({ actor }) =>
  Response.json({ projects: await listProjects(actor) }),
);

export const POST = authenticatedRoute(async ({ actor, request }) =>
  Response.json({ project: await createProject(actor, await readJson(request)) }, { status: 201 }),
);

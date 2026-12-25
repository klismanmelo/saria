import { createAccessKey } from "#src/features/access-keys/service.js";
import { authenticatedRoute, readJson } from "#src/lib/http.js";

export const POST = authenticatedRoute(async ({ actor, request }) =>
  Response.json(await createAccessKey(actor, await readJson(request)), { status: 201 }),
);

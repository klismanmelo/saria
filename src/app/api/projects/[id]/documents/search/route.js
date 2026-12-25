import { searchProjectKnowledge } from "#src/features/documents/service.js";
import { authenticatedRoute } from "#src/lib/http.js";

export const GET = authenticatedRoute(
  /** @param {{ actor: import("#src/lib/auth.js").Actor, params: { id: string }, request: Request }} context */
  async ({ actor, params, request }) => {
    const query = new URL(request.url).searchParams.get("q") ?? "";
    const found = await searchProjectKnowledge(actor, params.id, query);
    return Response.json({ results: found.map(({ text: _, ...result }) => result) });
  },
);

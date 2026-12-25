import { after } from "next/server";
import { processDocument, retryDocument } from "#src/features/documents/service.js";
import { authenticatedRoute } from "#src/lib/http.js";

export const POST = authenticatedRoute(
  /** @param {{ actor: import("#src/lib/auth.js").Actor, params: { id: string, documentId: string } }} context */
  async ({ actor, params }) => {
    if (await retryDocument(actor, params)) after(() => processDocument(params.documentId));
    return new Response(null, { status: 204 });
  },
);

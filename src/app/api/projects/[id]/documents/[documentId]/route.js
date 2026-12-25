import { deleteDocument, editDocument } from "#src/features/documents/service.js";
import { authenticatedRoute, readJson } from "#src/lib/http.js";

/** @typedef {{ actor: import("#src/lib/auth.js").Actor, params: { id: string, documentId: string }, request: Request }} Context */

export const PATCH = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params, request }) => {
    await editDocument(actor, params, await readJson(request));
    return new Response(null, { status: 204 });
  },
);

export const DELETE = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params }) => {
    await deleteDocument(actor, params);
    return new Response(null, { status: 204 });
  },
);

import { revokeAccessKey } from "#src/features/access-keys/service.js";
import { authenticatedRoute } from "#src/lib/http.js";

export const DELETE = authenticatedRoute(
  /** @param {{ actor: import("#src/lib/auth.js").Actor, params: { keyId: string } }} context */
  async ({ actor, params }) => {
    await revokeAccessKey(actor, params.keyId);
    return new Response(null, { status: 204 });
  },
);

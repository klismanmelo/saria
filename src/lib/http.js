import { randomUUID } from "node:crypto";
import { ZodError } from "zod";
import { DomainError } from "#src/domain/errors.js";
import { getActor } from "#src/lib/auth.js";
import { env } from "#src/lib/env.js";

/** @type {Record<import("#src/domain/errors.js").ErrorCode, number>} */
const STATUS = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  FORBIDDEN_ORIGIN: 403,
  INVALID_INPUT: 400,
  PROJECT_NOT_FOUND: 404,
  PROJECT_CONFIRMATION_MISMATCH: 422,
};

/** Único lugar que transforma erro em resposta HTTP. @param {unknown} error */
export function errorResponse(error) {
  if (error instanceof ZodError) {
    const fields = error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.message }));
    return Response.json({ error: { code: "INVALID_INPUT", fields } }, { status: 400 });
  }
  if (error instanceof DomainError) {
    return Response.json({ error: { code: error.code } }, { status: STATUS[error.code] });
  }
  const reference = randomUUID();
  console.error(`[erro ${reference}]`, error);
  return Response.json({ error: { code: "UNEXPECTED", reference } }, { status: 500 });
}

/** @param {Request} request */
function assertSameOrigin(request) {
  if (request.method === "GET" || request.method === "HEAD") return;
  const origin = request.headers.get("origin");
  if (origin && origin !== env().APP_URL) throw new DomainError("FORBIDDEN_ORIGIN");
}

/** @param {Request} request */
export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw new DomainError("INVALID_INPUT");
  }
}

/**
 * Envolve uma rota que exige sessão: confere a origem, identifica quem pede e
 * traduz erros.
 * @template {Record<string, string>} P
 * @param {(context: { request: Request, actor: import("#src/lib/auth.js").Actor, params: P }) => Promise<Response>} handler
 */
export function authenticatedRoute(handler) {
  /** @param {Request} request @param {{ params: Promise<P> }} context */
  return async (request, context) => {
    try {
      assertSameOrigin(request);
      const actor = await getActor(request.headers);
      if (!actor) throw new DomainError("UNAUTHENTICATED");
      return await handler({ request, actor, params: await context.params });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

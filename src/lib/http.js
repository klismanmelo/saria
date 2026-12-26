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
  DIAGRAM_NOT_FOUND: 404,
  DIAGRAM_CONFLICT: 409,
  DIAGRAM_INVALID: 422,
  VERSION_NOT_FOUND: 404,
  PAYLOAD_TOO_LARGE: 413,
  SIMULATION_NOT_READY: 422,
  SIMULATION_NOT_FOUND: 404,
  SCENARIO_NOT_FOUND: 404,
  SCENARIOS_FULL: 422,
  CONTEXT_NOT_FOUND: 404,
  CONTEXT_FULL: 422,
  SUGGESTION_NOT_FOUND: 404,
  SUGGESTION_DECIDED: 409,
  CONVERSATION_NOT_FOUND: 404,
  AI_CONVERSATION_BUSY: 409,
  AI_CONVERSATION_TOO_LONG: 422,
  AI_LIMIT_USER: 429,
  AI_LIMIT_PROJECT: 429,
  AI_NOT_CONFIGURED: 503,
  AI_NO_CREDIT: 503,
  ACCESS_KEY_NOT_FOUND: 404,
  ACCESS_KEY_LIMIT: 422,
  DOCUMENT_NOT_FOUND: 404,
  DOCUMENT_TYPE: 422,
  DOCUMENT_EMPTY: 422,
  DOCUMENT_TOO_LARGE: 413,
  DOCUMENTS_FULL: 422,
  DOCUMENT_NOT_READY: 409,
  AI_BUSY: 503,
  AI_UNAVAILABLE: 503,
  AI_TIMEOUT: 504,
  AI_REFUSED: 422,
  AI_INVALID_OUTPUT: 502,
};

/** Cobre com folga o maior diagrama aceito em uso normal. */
const MAX_BODY_BYTES = 4 * 1024 * 1024;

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

/** @param {Request} request @param {number} limit */
async function readBody(request, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > limit) throw new DomainError("PAYLOAD_TOO_LARGE");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Formulário com arquivo. @param {Request} request @param {number} limit */
export async function readForm(request, limit) {
  const body = await readBody(request, limit);
  try {
    return await new Response(body, { headers: { "content-type": request.headers.get("content-type") ?? "" } }).formData();
  } catch {
    throw new DomainError("INVALID_INPUT");
  }
}

/** @param {Request} request */
export async function readJson(request) {
  const body = await readBody(request, MAX_BODY_BYTES);
  try {
    return JSON.parse(body.toString("utf8"));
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

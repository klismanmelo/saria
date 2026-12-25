import { startReply } from "#src/features/ai/service.js";
import { authenticatedRoute, readJson } from "#src/lib/http.js";

/** @typedef {{ actor: import("#src/lib/auth.js").Actor, params: { id: string }, request: Request }} Context */

/**
 * Responde com um evento JSON por linha, enquanto a IA escreve. Fechar a conexão
 * interrompe a geração.
 */
export const POST = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params, request }) => {
    const { run } = await startReply(actor, params.id, await readJson(request));
    const closed = new AbortController();
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        await run(
          (event) => {
            if (!closed.signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
          },
          AbortSignal.any([closed.signal, request.signal]),
        );
        if (!closed.signal.aborted) controller.close();
      },
      cancel: () => closed.abort(),
    });
    return new Response(stream, {
      headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" },
    });
  },
);

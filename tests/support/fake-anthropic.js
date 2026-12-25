import { createServer } from "node:http";

/**
 * Servidor local que fala o protocolo de streaming da API da Anthropic. Testa a
 * SArIA de ponta a ponta sem chave, sem custo e sem depender do modelo. Não diz
 * nada sobre a qualidade das respostas reais: isso é medido por `npm run ai:eval`.
 *
 * @typedef {object} Script
 * @property {string} [text]
 * @property {{ name: string, input: unknown }[]} [tools]
 * @property {string} [stop]
 * @property {boolean} [hang] envia o texto e nunca termina
 * @property {number} [status] responde com este erro HTTP
 * @property {string} [message] mensagem do erro
 * @property {number} [delay] pausa entre os trechos do texto, em ms
 */

let sequence = 0;

/** @param {(body: any) => Script} respond @param {number} [port] */
export async function startFakeAnthropic(respond, port = 0) {
  /** @type {any[]} */
  const requests = [];
  const closed = { count: 0 };
  const server = createServer(async (request, response) => {
    let raw = "";
    for await (const chunk of request) raw += chunk;
    const body = JSON.parse(raw || "{}");
    requests.push(body);
    const { text = "", tools = [], stop, hang, status, message = "falha simulada", delay = 0 } = respond(body);
    if (status) {
      response.writeHead(status, { "content-type": "application/json", "x-should-retry": "false" });
      response.end(JSON.stringify({ type: "error", error: { type: "api_error", message } }));
      return;
    }
    response.on("close", () => {
      if (!response.writableEnded) closed.count += 1;
    });
    response.writeHead(200, { "content-type": "text/event-stream" });
    /** @param {string} type @param {object} data */
    const send = (type, data) => response.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    let index = 0;
    /** @param {object} block @param {object[]} deltas */
    const block = async (block, deltas) => {
      send("content_block_start", { index, content_block: block });
      for (const delta of deltas) {
        send("content_block_delta", { index, delta });
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      }
      send("content_block_stop", { index });
      index += 1;
    };
    send("message_start", {
      message: {
        id: `msg_${(sequence += 1)}`,
        type: "message",
        role: "assistant",
        model: body.model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 10, cache_creation_input_tokens: 1000, cache_read_input_tokens: 2000, output_tokens: 1 },
      },
    });
    await block({ type: "thinking", thinking: "", signature: "" }, [{ type: "signature_delta", signature: `sig-${sequence}` }]);
    if (text) await block({ type: "text", text: "" }, (text.match(/\S+\s*/g) ?? []).map((part) => ({ type: "text_delta", text: part })));
    if (hang) return;
    for (const tool of tools) {
      await block({ type: "tool_use", id: `toolu_${(sequence += 1)}`, name: tool.name, input: {} }, [
        { type: "input_json_delta", partial_json: JSON.stringify(tool.input) },
      ]);
    }
    send("message_delta", {
      delta: { stop_reason: stop ?? (tools.length ? "tool_use" : "end_turn"), stop_sequence: null },
      usage: { output_tokens: 100 },
    });
    send("message_stop", {});
    response.end();
  });
  await new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(undefined)));
  const address = /** @type {import("node:net").AddressInfo} */ (server.address());
  return {
    url: `http://127.0.0.1:${address.port}`,
    requests,
    closed,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

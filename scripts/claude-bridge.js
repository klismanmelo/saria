/**
 * O app do Claude abre este programa e conversa com ele pela entrada e saída
 * padrão. Cada pedido segue para a SArIA aberta neste computador.
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createMcpServer } from "#src/features/ai/mcp-server.js";

const { SARIA_URL, SARIA_KEY } = process.env;

/** @param {string} text */
const failure = (text) => ({ content: [{ type: /** @type {const} */ ("text"), text }], isError: true });

const server = createMcpServer(async (name, input) => {
  let response;
  try {
    response = await fetch(`${SARIA_URL}/api/mcp`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${SARIA_KEY}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: input } }),
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    return failure(`A SArIA não respondeu em ${SARIA_URL}. Peça para a pessoa abrir a SArIA neste computador e tentar de novo.`);
  }
  if (response.status === 401) return failure("A SArIA recusou a chave de acesso. Peça para a pessoa entrar na SArIA de novo e, se não resolver, criar outra chave em Conectar ao Claude.");
  const body = await response.json().catch(() => null);
  return body?.result ?? failure("A SArIA teve um erro inesperado. Tente de novo.");
});
await server.connect(new StdioServerTransport());

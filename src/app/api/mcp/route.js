import { actorOfKey } from "#src/features/access-keys/service.js";
import { handleMcp } from "#src/features/ai/mcp-service.js";
import { errorResponse, readJson } from "#src/lib/http.js";

/** Porta de entrada do Claude de cada pessoa. Usa a chave de acesso, nunca a sessão do navegador. @param {Request} request */
export async function POST(request) {
  try {
    return await handleMcp(await actorOfKey(request.headers), request, await readJson(request));
  } catch (error) {
    return errorResponse(error);
  }
}

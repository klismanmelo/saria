/** Erro de API com o código estável do servidor. */
export class ApiError extends Error {
  /** @param {string} code @param {{ path: string, code: string }[]} [fields] */
  constructor(code, fields = []) {
    super(code);
    this.code = code;
    this.fields = fields;
  }
}

/** @param {string} path @param {{ method?: string, body?: unknown, keepalive?: boolean }} [options] */
export async function api(path, { method = "GET", body, keepalive } = {}) {
  // Um formulário com arquivo segue como está: o navegador define o tipo.
  const json = body !== undefined && !(body instanceof FormData);
  let response;
  try {
    response = await fetch(path, {
      method,
      keepalive,
      headers: json ? { "content-type": "application/json" } : undefined,
      body: json ? JSON.stringify(body) : /** @type {FormData | undefined} */ (body),
    });
  } catch {
    throw new ApiError("NETWORK");
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(data?.error?.code ?? "UNEXPECTED", data?.error?.fields);
  return data;
}

/**
 * Envia e recebe um evento JSON por linha, até o servidor terminar.
 * @param {string} path @param {{ body: unknown, signal: AbortSignal, onEvent: (event: any) => void }} options
 */
export async function apiStream(path, { body, signal, onEvent }) {
  let response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new ApiError("NETWORK");
  }
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => null);
    throw new ApiError(data?.error?.code ?? "UNEXPECTED", data?.error?.fields);
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  try {
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      const lines = (rest + part.value).split("\n");
      rest = lines.pop() ?? "";
      for (const line of lines) if (line) onEvent(JSON.parse(line));
    }
  } catch (error) {
    if (signal.aborted) throw error;
    throw new ApiError("NETWORK");
  }
}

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
  let response;
  try {
    response = await fetch(path, {
      method,
      keepalive,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("NETWORK");
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(data?.error?.code ?? "UNEXPECTED", data?.error?.fields);
  return data;
}

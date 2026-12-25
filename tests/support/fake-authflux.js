import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";

/**
 * Faz o papel do AuthFlux: mesmos endereços, código de um uso com PKCE e refresh
 * token de um uso. Aceita qualquer nome e e-mail, sem senha.
 */

/** @typedef {{ name: string, email: string, verified?: boolean }} Person */
/** @typedef {Awaited<ReturnType<typeof startFakeAuthFlux>>} FakeAuthFlux */

const CLIENT = { id: "saria", secret: "segredo-de-teste" };

const page = `<!doctype html><html lang="pt-br"><title>AuthFlux de teste</title>
<form method="post"><label>Nome <input name="name"></label><label>E-mail <input name="email"></label>
<label><input type="checkbox" name="verified"> Confirmado</label><button>Entrar</button></form></html>`;

export async function startFakeAuthFlux(port = 0) {
  /** Pessoas por e-mail. @type {Map<string, { sub: string, name: string, email: string, email_verified: boolean }>} */
  const people = new Map();
  /** @type {Set<string>} */
  const blocked = new Set();
  /** @type {Map<string, { email: string, challenge: string | null, redirectUri: string | null }>} */
  const codes = new Map();
  /** Tokens válidos e o e-mail de cada um. @type {Map<string, string>} */
  const access = new Map();
  /** @type {Map<string, string>} */
  const refresh = new Map();
  const state = { down: false, renewals: 0, expiresIn: 900 };

  /** Endereço de volta, com o código. @param {string} url @param {Person} person */
  function approve(url, { name, email, verified = false }) {
    const query = new URL(url).searchParams;
    if (query.get("client_id") !== CLIENT.id) throw new Error("client_id desconhecido");
    const known = people.get(email);
    people.set(email, { sub: known?.sub ?? randomUUID(), name, email, email_verified: verified || known?.email_verified === true });
    const code = randomUUID();
    codes.set(code, { email, challenge: query.get("code_challenge"), redirectUri: query.get("redirect_uri") });
    const back = new URL(query.get("redirect_uri") ?? "");
    back.searchParams.set("code", code);
    back.searchParams.set("state", query.get("state") ?? "");
    return back.href;
  }

  /** @param {string} email */
  function issue(email) {
    const tokens = { access_token: randomUUID(), refresh_token: randomUUID(), token_type: "Bearer", expires_in: state.expiresIn };
    access.set(tokens.access_token, email);
    refresh.set(tokens.refresh_token, email);
    return tokens;
  }

  /** @param {URLSearchParams} form */
  function token(form) {
    if (form.get("client_id") !== CLIENT.id || form.get("client_secret") !== CLIENT.secret) return { status: 401, body: { error: "invalid_client" } };
    const refused = { status: 400, body: { error: "invalid_grant" } };
    if (form.get("grant_type") === "refresh_token") {
      state.renewals += 1;
      const used = form.get("refresh_token") ?? "";
      const email = refresh.get(used);
      refresh.delete(used);
      return email && !blocked.has(email) ? { status: 200, body: issue(email) } : refused;
    }
    const code = codes.get(form.get("code") ?? "");
    codes.delete(form.get("code") ?? "");
    const challenge = createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url");
    if (!code || code.challenge !== challenge || code.redirectUri !== form.get("redirect_uri")) return refused;
    return { status: 200, body: issue(code.email) };
  }

  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const form = new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
    const url = new URL(request.url ?? "/", "http://authflux.test");
    /** @param {number} status @param {unknown} body */
    const json = (status, body) => response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));

    if (state.down) return json(503, { error: "unavailable" });
    if (url.pathname === "/oauth/authorize") {
      if (request.method === "GET") return response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page);
      const person = { name: form.get("name") ?? "", email: form.get("email") ?? "", verified: form.has("verified") };
      return response.writeHead(303, { location: approve(url.href, person) }).end();
    }
    if (url.pathname === "/api/oauth/token") {
      const { status, body } = token(form);
      return json(status, body);
    }
    if (url.pathname === "/api/oauth/userinfo") {
      const email = access.get(request.headers.authorization?.replace("Bearer ", "") ?? "");
      return email && !blocked.has(email) ? json(200, people.get(email)) : json(401, { error: "invalid_token" });
    }
    return response.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(undefined)));
  server.unref();
  const address = /** @type {import("node:net").AddressInfo} */ (server.address());

  return {
    url: `http://127.0.0.1:${address.port}`,
    state,
    blocked,
    approve,
    reset() {
      for (const store of [people, blocked, codes, access, refresh]) store.clear();
      Object.assign(state, { down: false, renewals: 0, expiresIn: 900 });
    },
  };
}

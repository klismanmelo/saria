import { randomUUID } from "node:crypto";
import { auth } from "#src/lib/auth.js";
import { db } from "#src/lib/db.js";

export const APP_URL = "http://localhost:3000";

/** O AuthFlux de mentira aberto por env.js. @type {import("../support/fake-authflux.js").FakeAuthFlux} */
export const authflux = /** @type {any} */ (globalThis).authflux;

export async function resetDatabase() {
  authflux.reset();
  await db().project.deleteMany();
  await db().user.deleteMany();
  await db().rateLimit.deleteMany();
  await db().aiUsage.deleteMany();
}

/** @param {string} path @param {{ method?: string, body?: unknown, cookie?: string, origin?: string }} [options] */
export function request(path, { method = "GET", body, cookie, origin = APP_URL } = {}) {
  const headers = new Headers({ origin });
  if (cookie) headers.set("cookie", cookie);
  if (body !== undefined) headers.set("content-type", "application/json");
  return new Request(new URL(path, APP_URL), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/** @param {string} path @param {unknown} body */
export const authPost = (path, body) =>
  auth().handler(request(`/api/auth${path}`, { method: "POST", body }));

/** @param {Response} response */
export const cookieOf = (response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");

/**
 * Entra pelo fluxo real, do botão à volta do AuthFlux.
 * @param {import("../support/fake-authflux.js").Person} person
 */
export async function signIn(person) {
  const start = await authPost("/sign-in/social", { provider: "authflux", callbackURL: "/projetos", errorCallbackURL: "/entrar" });
  const { url } = await start.json();
  const back = await auth().handler(request(authflux.approve(url, person), { cookie: cookieOf(start) }));
  return { location: back.headers.get("location"), cookie: cookieOf(back) };
}

/** @param {string} name */
export async function signedInUser(name) {
  const person = { name, email: `${name.toLowerCase()}-${randomUUID()}@exemplo.com` };
  const { cookie } = await signIn(person);
  const user = await db().user.findUniqueOrThrow({ where: { email: person.email } });
  return { id: user.id, email: person.email, cookie };
}

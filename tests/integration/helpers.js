import { randomUUID } from "node:crypto";
import { auth } from "#src/lib/auth.js";
import { db } from "#src/lib/db.js";
import { memoryOutbox } from "#src/services/email/mailer.js";

export const APP_URL = "http://localhost:3000";
export const PASSWORD = "senha-bem-comprida";

export async function resetDatabase() {
  memoryOutbox.length = 0;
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

/** @param {string} to @returns {string} */
export function lastLinkFor(to) {
  const email = memoryOutbox.findLast((message) => message.to === to);
  const link = email?.text.match(/https?:\S+/)?.[0];
  if (!link) throw new Error(`Nenhum link enviado para ${to}`);
  return link;
}

/** @param {Response} response */
export const cookieOf = (response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");

/** Cadastra e confirma uma pessoa pelo fluxo real. @param {string} name */
export async function signedInUser(name) {
  const email = `${name.toLowerCase()}-${randomUUID()}@exemplo.com`;
  await authPost("/sign-up/email", { name, email, password: PASSWORD });
  const verified = await auth().handler(new Request(lastLinkFor(email)));
  const user = await db().user.findUniqueOrThrow({ where: { email } });
  return { id: user.id, email, cookie: cookieOf(verified) };
}

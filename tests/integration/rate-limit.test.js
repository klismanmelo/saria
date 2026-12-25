import { beforeEach, expect, test, vi } from "vitest";

// Definido antes de carregar a autenticação: aqui o limite fica ligado.
vi.hoisted(() => { process.env.AUTH_RATE_LIMIT = "true"; });

import { auth } from "#src/lib/auth.js";
import { request, resetDatabase } from "./helpers.js";

beforeEach(resetDatabase);

test("bloqueia tentativas seguidas de entrar", async () => {
  const attempt = async () => {
    const signIn = request("/api/auth/sign-in/email", {
      method: "POST",
      body: { email: "ana@exemplo.com", password: "tentativa-errada" },
    });
    signIn.headers.set("x-forwarded-for", "203.0.113.7");
    return (await auth().handler(signIn)).status;
  };
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push(await attempt());
  expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
});

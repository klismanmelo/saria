import { beforeEach, expect, test, vi } from "vitest";

// Definido antes de carregar a autenticação: aqui o limite fica ligado.
vi.hoisted(() => { process.env.AUTH_RATE_LIMIT = "true"; });

import { auth } from "#src/lib/auth.js";
import { request, resetDatabase } from "./helpers.js";

beforeEach(resetDatabase);

test("bloqueia tentativas seguidas de entrar", async () => {
  const attempt = async () => {
    const signIn = request("/api/auth/sign-in/social", {
      method: "POST",
      body: { provider: "authflux" },
    });
    signIn.headers.set("x-forwarded-for", "203.0.113.7");
    return (await auth().handler(signIn)).status;
  };
  const statuses = [];
  for (let i = 0; i < 11; i++) statuses.push(await attempt());
  expect(statuses).toEqual([...Array(10).fill(200), 429]);
});

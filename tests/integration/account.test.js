import { beforeEach, expect, test } from "vitest";
import { auth, getActor } from "#src/lib/auth.js";
import { memoryOutbox } from "#src/services/email/mailer.js";
import { APP_URL, PASSWORD, authPost, cookieOf, lastLinkFor, resetDatabase, signedInUser } from "./helpers.js";

beforeEach(resetDatabase);

const person = { name: "Ana", email: "ana@exemplo.com", password: PASSWORD };

test("só entra depois de confirmar o e-mail", async () => {
  expect((await authPost("/sign-up/email", person)).status).toBe(200);
  expect((await authPost("/sign-in/email", person)).status).toBe(403);

  const verified = await auth().handler(new Request(lastLinkFor(person.email)));
  const actor = await getActor(new Headers({ cookie: cookieOf(verified) }));
  expect(actor).toMatchObject({ name: "Ana", email: person.email });

  expect((await authPost("/sign-in/email", person)).status).toBe(200);
});

test("recusa senha curta e senha errada", async () => {
  expect((await authPost("/sign-up/email", { ...person, password: "curta" })).status).toBe(400);
  const { email } = await signedInUser("Bia");
  expect((await authPost("/sign-in/email", { email, password: "outra-senha-qualquer" })).status).toBe(401);
});

test("trocar a senha encerra as sessões antigas", async () => {
  const user = await signedInUser("Caio");
  await authPost("/request-password-reset", { email: user.email, redirectTo: "/redefinir-senha" });

  const callback = await auth().handler(new Request(lastLinkFor(user.email)));
  const token = new URL(callback.headers.get("location") ?? "", APP_URL).searchParams.get("token");
  const newPassword = "outra-senha-comprida";
  expect((await authPost("/reset-password", { token, newPassword })).status).toBe(200);

  expect(await getActor(new Headers({ cookie: user.cookie }))).toBeNull();
  expect((await authPost("/sign-in/email", { email: user.email, password: PASSWORD })).status).toBe(401);
  expect((await authPost("/sign-in/email", { email: user.email, password: newPassword })).status).toBe(200);
  // O link vale uma vez só.
  expect((await authPost("/reset-password", { token, newPassword })).status).toBe(400);
});

test("não revela se um e-mail tem conta", async () => {
  const user = await signedInUser("Davi");
  memoryOutbox.length = 0;
  const known = await authPost("/request-password-reset", { email: user.email, redirectTo: "/redefinir-senha" });
  const unknown = await authPost("/request-password-reset", { email: "x@exemplo.com", redirectTo: "/redefinir-senha" });
  expect([known.status, await known.json()]).toEqual([unknown.status, await unknown.json()]);
  expect(memoryOutbox).toHaveLength(1);
});

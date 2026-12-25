import { beforeEach, expect, test } from "vitest";
import { actorOfKey, createAccessKey } from "#src/features/access-keys/service.js";
import { getActor } from "#src/lib/auth.js";
import { db } from "#src/lib/db.js";
import { authPost, authflux, resetDatabase, signIn, signedInUser } from "./helpers.js";

beforeEach(resetDatabase);

const ana = { name: "Ana", email: "ana@exemplo.com" };

/** @param {string} cookie */
const actorOf = (cookie) => getActor(new Headers({ cookie }));
/** Deixa vencer o token do AuthFlux, como depois de 15 minutos. */
const expireTokens = () => db().account.updateMany({ data: { accessTokenExpiresAt: new Date(0) } });
/** @param {string} key */
const byKey = (key) => actorOfKey(new Headers({ authorization: `Bearer ${key}` }));

test("entra pelo AuthFlux e volta para a mesma conta", async () => {
  const first = await signIn(ana);
  expect(first.location).toMatch(/\/projetos$/);
  const actor = await actorOf(first.cookie);
  expect(actor).toMatchObject(ana);
  const second = await signIn(ana);
  expect(await actorOf(second.cookie)).toEqual(actor);
});

test("não existe mais entrada com senha", async () => {
  expect((await authPost("/sign-up/email", { ...ana, password: "senha-bem-comprida" })).status).toBe(400);
  expect((await authPost("/sign-in/email", { email: ana.email, password: "senha-bem-comprida" })).status).toBe(400);
});

test("os tokens do AuthFlux ficam cifrados no banco", async () => {
  await signIn(ana);
  const { accessToken, refreshToken } = await db().account.findFirstOrThrow();
  for (const token of [accessToken, refreshToken]) expect(token).not.toMatch(/^[\da-f]{8}-/);
});

test("conta que já existia só é ligada com e-mail confirmado", async () => {
  const old = await db().user.create({ data: { ...ana, emailVerified: true } });
  const { key } = await createAccessKey({ userId: old.id, ...ana }, { name: "Mac" });

  const refused = await signIn(ana);
  expect(refused.location).toContain("/entrar?error=account_not_linked");
  expect(await actorOf(refused.cookie)).toBeNull();

  const linked = await signIn({ ...ana, verified: true });
  expect(await actorOf(linked.cookie)).toMatchObject({ userId: old.id });
  expect(await byKey(key)).toMatchObject({ userId: old.id });
});

test("quem prova que é dono do e-mail derruba o acesso de quem o usou antes", async () => {
  const before = await signIn(ana);
  const actor = await actorOf(before.cookie);
  if (!actor) throw new Error("sem sessão");
  const { key } = await createAccessKey(actor, { name: "Outra pessoa" });

  const owner = await signIn({ ...ana, verified: true });
  expect(await actorOf(owner.cookie)).toMatchObject({ userId: actor.userId });
  expect(await actorOf(before.cookie)).toBeNull();
  await expect(byKey(key)).rejects.toThrow("UNAUTHENTICATED");
});

test("bloqueio no AuthFlux encerra a sessão e a chave do Claude", async () => {
  const user = await signedInUser("Bia");
  const { key } = await createAccessKey({ userId: user.id, name: "Bia", email: user.email }, { name: "Mac" });
  authflux.blocked.add(user.email);
  await expireTokens();
  await expect(byKey(key)).rejects.toThrow("UNAUTHENTICATED");
  expect(await actorOf(user.cookie)).toBeNull();
  expect(await db().session.count()).toBe(0);
});

test("pedidos simultâneos renovam uma vez só", async () => {
  const { cookie } = await signedInUser("Caio");
  await expireTokens();
  const actors = await Promise.all(Array.from({ length: 6 }, () => actorOf(cookie)));
  expect(actors.every(Boolean)).toBe(true);
  expect(authflux.state.renewals).toBe(1);
  await expireTokens();
  expect(await actorOf(cookie)).not.toBeNull();
  expect(authflux.state.renewals).toBe(2);
});

test("com o AuthFlux fora do ar, quem já entrou continua", async () => {
  const { cookie } = await signedInUser("Davi");
  authflux.state.down = true;
  await expireTokens();
  expect(await actorOf(cookie)).not.toBeNull();
  authflux.state.down = false;
  await expireTokens();
  expect(await actorOf(cookie)).not.toBeNull();
});

import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { countKeys, findKey, insertKey, listKeysOf, removeKey, touchKey } from "./repository.js";
import { DomainError } from "#src/domain/errors.js";
import { hasAccess } from "#src/lib/auth.js";

/**
 * Chaves de acesso do Claude. Uma chave vale como a pessoa, mas só nas
 * ferramentas do MCP: ler projetos e enviar propostas.
 */

/** @typedef {import("#src/lib/auth.js").Actor} Actor */

const PREFIX = "saria_";
const MAX_KEYS = 10;
const nameSchema = z.strictObject({
  name: z.string().transform((value) => value.trim()).pipe(z.string().min(1, "NAME_REQUIRED").max(80, "NAME_TOO_LONG")),
});

/** A chave tem 256 bits aleatórios, então um hash simples basta. @param {string} key */
const hashOf = (key) => createHash("sha256").update(key).digest("hex");

/** @param {Actor} actor */
export const listAccessKeys = (actor) => listKeysOf(actor.userId);

/** A chave só aparece nesta resposta. @param {Actor} actor @param {unknown} input */
export async function createAccessKey(actor, input) {
  const { name } = nameSchema.parse(input);
  if ((await countKeys(actor.userId)) >= MAX_KEYS) throw new DomainError("ACCESS_KEY_LIMIT");
  const key = PREFIX + randomBytes(32).toString("base64url");
  const { id } = await insertKey({ userId: actor.userId, name, hash: hashOf(key) });
  return { id, key };
}

/** @param {Actor} actor @param {string} id */
export async function revokeAccessKey(actor, id) {
  const valid = z.uuid().safeParse(id).success;
  if (!valid || !(await removeKey(actor.userId, id))) throw new DomainError("ACCESS_KEY_NOT_FOUND");
}

/** Quem é o dono da chave enviada em `Authorization`. @param {Headers} headers @returns {Promise<Actor>} */
export async function actorOfKey(headers) {
  const key = headers.get("authorization")?.match(/^Bearer (saria_[\w-]{43})$/)?.[1];
  const found = key ? await findKey(hashOf(key)) : null;
  if (!found || !(await hasAccess(found.user.id))) throw new DomainError("UNAUTHENTICATED");
  // Uma escrita por minuto basta para mostrar o último uso.
  if (!found.lastUsedAt || Date.now() - found.lastUsedAt.getTime() > 60_000) await touchKey(found.id);
  return { userId: found.user.id, name: found.user.name, email: found.user.email };
}

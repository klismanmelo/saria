import { symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";
import { db } from "#src/lib/db.js";
import { env } from "#src/lib/env.js";

/**
 * O acesso à SArIA depende do AuthFlux. A cada token vencido, no máximo 15
 * minutos, a SArIA renova com ele: se a pessoa foi bloqueada, a renovação é
 * recusada e o acesso termina.
 */

export const PROVIDER = "authflux";

const TIMEOUT_MS = 5_000;
/** Com o AuthFlux fora do ar, quem já entrou continua e a SArIA tenta de novo depois disso. */
const RETRY_MS = 60_000;

/** @typedef {{ accessToken: string, refreshToken: string, expiresAt: Date }} Tokens */

/** Tokens novos, `null` se o AuthFlux recusou ou `undefined` se ele não respondeu. @param {string} refreshToken @returns {Promise<Tokens | null | undefined>} */
async function refresh(refreshToken) {
  const { AUTHFLUX_URL, AUTHFLUX_CLIENT_ID, AUTHFLUX_CLIENT_SECRET } = env();
  try {
    const response = await fetch(`${AUTHFLUX_URL}/api/oauth/token`, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: AUTHFLUX_CLIENT_ID,
        client_secret: AUTHFLUX_CLIENT_SECRET,
      }),
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = await response.json();
    if (response.ok) {
      return {
        accessToken: body.access_token,
        refreshToken: body.refresh_token,
        expiresAt: new Date(Date.now() + body.expires_in * 1000),
      };
    }
    if (body.error === "invalid_grant") return null;
    console.error(`[authflux] a renovação respondeu ${response.status}`, body.error);
  } catch (error) {
    console.error("[authflux] sem resposta na renovação", error);
  }
  return undefined;
}

/**
 * O refresh token vale um uso, e repetir encerra o acesso. Por isso só um pedido
 * renova, e os que chegam junto seguem sem esperar.
 * @param {string} accountId @param {import("better-auth/crypto").SecretConfig | string} key
 */
const renew = (accountId, key) =>
  db().$transaction(
    async (tx) => {
      /** @type {{ userId: string, refreshToken: string | null, accessTokenExpiresAt: Date | null }[]} */
      const [account] = await tx.$queryRaw`
        SELECT "userId", "refreshToken", "accessTokenExpiresAt" FROM "account"
        WHERE "id" = ${accountId}::uuid FOR UPDATE SKIP LOCKED`;
      if (!account) return true;
      if (!account.refreshToken) return false;
      if (isCurrent(account.accessTokenExpiresAt)) return true;

      const tokens = await refresh(await symmetricDecrypt({ key, data: account.refreshToken }));
      const where = { id: accountId };
      if (tokens === undefined) {
        await tx.account.update({ where, data: { accessTokenExpiresAt: new Date(Date.now() + RETRY_MS) } });
        return true;
      }
      if (tokens === null) {
        await tx.account.update({ where, data: { accessToken: null, refreshToken: null } });
        await tx.session.deleteMany({ where: { userId: account.userId } });
        return false;
      }
      await tx.account.update({
        where,
        data: {
          accessToken: await symmetricEncrypt({ key, data: tokens.accessToken }),
          refreshToken: await symmetricEncrypt({ key, data: tokens.refreshToken }),
          accessTokenExpiresAt: tokens.expiresAt,
        },
      });
      return true;
    },
    { timeout: TIMEOUT_MS * 2 },
  );

/** @param {Date | null} expiresAt */
const isCurrent = (expiresAt) => expiresAt !== null && expiresAt > new Date();

/**
 * O AuthFlux ainda reconhece esta pessoa?
 * @param {string} userId @param {Parameters<typeof renew>[1]} key
 */
export async function isAllowed(userId, key) {
  const account = await db().account.findFirst({
    where: { userId, providerId: PROVIDER },
    select: { id: true, refreshToken: true, accessTokenExpiresAt: true },
  });
  if (!account?.refreshToken) return false;
  return isCurrent(account.accessTokenExpiresAt) || renew(account.id, key);
}

import { prismaAdapter } from "@better-auth/prisma-adapter";
import { betterAuth } from "better-auth";
import { genericOAuth } from "better-auth/plugins";
import { PROVIDER, isAllowed } from "#src/lib/authflux.js";
import { db } from "#src/lib/db.js";
import { env } from "#src/lib/env.js";

function createAuth() {
  const config = env();
  return betterAuth({
    appName: "SArIA",
    baseURL: config.APP_URL,
    secret: config.BETTER_AUTH_SECRET,
    trustedOrigins: [config.APP_URL],
    database: prismaAdapter(db(), { provider: "postgresql" }),
    advanced: { database: { generateId: "uuid" } },
    account: { encryptOAuthTokens: true },
    // A conta é cuidada no AuthFlux, e só `authflux.js` renova os tokens.
    disabledPaths: ["/update-user", "/link-social", "/unlink-account", "/get-access-token", "/refresh-token"],
    onAPIError: { errorURL: `${config.APP_URL}/entrar` },
    plugins: [
      genericOAuth({
        config: [
          {
            providerId: PROVIDER,
            clientId: config.AUTHFLUX_CLIENT_ID,
            clientSecret: config.AUTHFLUX_CLIENT_SECRET,
            authorizationUrl: `${config.AUTHFLUX_URL}/oauth/authorize`,
            tokenUrl: `${config.AUTHFLUX_URL}/api/oauth/token`,
            userInfoUrl: `${config.AUTHFLUX_URL}/api/oauth/userinfo`,
            accountSubject: ({ profile }) => profile.sub ?? "",
          },
        ],
      }),
    ],
    databaseHooks: {
      user: {
        update: {
          // O e-mail acabou de ser confirmado. Antes disso, a conta podia estar
          // com outra pessoa: o que ela deixou aberto deixa de valer.
          after: async (user) => {
            if (!user.emailVerified) return;
            await db().accessKey.deleteMany({ where: { userId: user.id } });
            await db().session.deleteMany({ where: { userId: user.id } });
          },
        },
      },
    },
    rateLimit: {
      enabled: config.AUTH_RATE_LIMIT,
      storage: "database",
      window: 60,
      max: 60,
      customRules: { "/sign-in/social": { window: 60, max: 10 } },
    },
  });
}

/** @type {ReturnType<typeof createAuth> | undefined} */
let instance;

export function auth() {
  instance ??= createAuth();
  return instance;
}

/** @typedef {{ userId: string, name: string, email: string }} Actor */

/** O AuthFlux ainda reconhece esta pessoa? @param {string} userId */
export const hasAccess = async (userId) => isAllowed(userId, (await auth().$context).secretConfig);

/**
 * Quem está fazendo o pedido, ou `null` sem sessão válida.
 * @param {Headers} headers
 * @returns {Promise<Actor | null>}
 */
export async function getActor(headers) {
  const session = await auth().api.getSession({ headers });
  if (!session || !(await hasAccess(session.user.id))) return null;
  return { userId: session.user.id, name: session.user.name, email: session.user.email };
}

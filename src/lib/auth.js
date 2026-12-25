import { prismaAdapter } from "@better-auth/prisma-adapter";
import { betterAuth } from "better-auth";
import { after } from "next/server";
import { db } from "#src/lib/db.js";
import { env } from "#src/lib/env.js";
import { sendEmail } from "#src/services/email/mailer.js";
import { resetPasswordEmail, verificationEmail } from "#src/services/email/templates.js";

export const PASSWORD_MIN = 10;

/**
 * O envio não segura a resposta: além de ser mais rápido, o tempo de resposta
 * não revela se o e-mail existe. `after` mantém o servidor ativo até o fim, o
 * que a Vercel não faz com uma promessa solta.
 * @param {import("#src/services/email/mailer.js").Email} email
 */
function deliver(email) {
  after(sendEmail(email).catch((error) => console.error("[email] falha no envio", error)));
}

function createAuth() {
  const config = env();
  return betterAuth({
    appName: "SArIA",
    baseURL: config.APP_URL,
    secret: config.BETTER_AUTH_SECRET,
    trustedOrigins: [config.APP_URL],
    database: prismaAdapter(db(), { provider: "postgresql" }),
    advanced: { database: { generateId: "uuid" } },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: PASSWORD_MIN,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) =>
        deliver({ to: user.email, ...resetPasswordEmail({ name: user.name, url }) }),
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      expiresIn: 60 * 60,
      sendVerificationEmail: async ({ user, url }) =>
        deliver({ to: user.email, ...verificationEmail({ name: user.name, url }) }),
    },
    rateLimit: {
      enabled: config.AUTH_RATE_LIMIT,
      storage: "database",
      window: 60,
      max: 60,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 5 },
        "/request-password-reset": { window: 60, max: 3 },
        "/send-verification-email": { window: 60, max: 3 },
      },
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

/**
 * Quem está fazendo o pedido, ou `null` sem sessão válida.
 * @param {Headers} headers
 * @returns {Promise<Actor | null>}
 */
export async function getActor(headers) {
  const session = await auth().api.getSession({ headers });
  if (!session) return null;
  return { userId: session.user.id, name: session.user.name, email: session.user.email };
}

import { z } from "zod";

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    APP_URL: z.url({ protocol: /^https?$/ }).transform((value) => new URL(value).origin),
    BETTER_AUTH_SECRET: z.string().min(32),
    SMTP_URL: z.string().regex(/^(smtps?:\/\/|memory:$)/),
    EMAIL_FROM: z.string().min(3),
    AUTH_RATE_LIMIT: z.enum(["true", "false"]).default("true").transform((value) => value === "true"),
  })
  .refine((env) => env.NODE_ENV !== "production" || env.SMTP_URL !== "memory:", {
    path: ["SMTP_URL"],
    message: "a caixa em memória é só para testes",
  });

/** @param {Record<string, string | undefined>} source */
export function parseEnv(source) {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  // Mostra quais variáveis estão erradas, nunca os valores.
  const problems = result.error.issues.map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`);
  throw new Error(`Configuração inválida. Confira o arquivo .env:\n${problems.join("\n")}`);
}

/** @type {ReturnType<typeof parseEnv> | undefined} */
let cached;

/** Lida na primeira utilização, para o build não exigir segredos. */
export function env() {
  cached ??= parseEnv(process.env);
  return cached;
}

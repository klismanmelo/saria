import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

if (!process.env.DATABASE_URL && existsSync(".env")) process.loadEnvFile(".env");

const PORT = 3100;
const APP_URL = `http://localhost:${PORT}`;
const database = new URL(process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL ?? "");
if (!database.pathname.endsWith("_e2e")) database.pathname += "_e2e";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 45_000,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: APP_URL,
    locale: "pt-BR",
    trace: "retain-on-failure",
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined },
  },
  webServer: {
    // Testa a versão de produção, contra banco e SMTP reais.
    command: `npx prisma migrate deploy && npx next start -p ${PORT}`,
    url: `${APP_URL}/entrar`,
    env: {
      DATABASE_URL: database.toString(),
      APP_URL,
      BETTER_AUTH_SECRET: "segredo-usado-somente-nos-testes-automaticos",
      SMTP_URL: process.env.SMTP_URL ?? "smtp://localhost:1025",
      EMAIL_FROM: "SArIA <teste@saria.local>",
      AUTH_RATE_LIMIT: "false",
    },
  },
});

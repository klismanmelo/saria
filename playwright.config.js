import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

if (!process.env.DATABASE_URL && existsSync(".env")) process.loadEnvFile(".env");

const PORT = 3100;
const FAKE_AI_PORT = 3101;
const FAKE_AUTHFLUX_PORT = 3102;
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
  webServer: [
    {
      // Faz o papel da API da Anthropic: sem chave, sem custo e com respostas fixas.
      command: "node tests/e2e/fake-ai.js",
      port: FAKE_AI_PORT,
      env: { FAKE_AI_PORT: String(FAKE_AI_PORT) },
    },
    {
      command: "node tests/e2e/fake-authflux.js",
      port: FAKE_AUTHFLUX_PORT,
      env: { FAKE_AUTHFLUX_PORT: String(FAKE_AUTHFLUX_PORT) },
    },
    {
      // Testa a versão de produção, contra um banco real.
      command: `npx prisma migrate deploy && npx next start -p ${PORT}`,
      url: `${APP_URL}/entrar`,
      env: {
        DATABASE_URL: database.toString(),
        APP_URL,
        BETTER_AUTH_SECRET: "segredo-usado-somente-nos-testes-automaticos",
        AUTHFLUX_URL: `http://127.0.0.1:${FAKE_AUTHFLUX_PORT}`,
        AUTHFLUX_CLIENT_ID: "saria",
        AUTHFLUX_CLIENT_SECRET: "segredo-de-teste",
        AUTH_RATE_LIMIT: "false",
        ANTHROPIC_API_KEY: "chave-de-teste",
        ANTHROPIC_BASE_URL: `http://127.0.0.1:${FAKE_AI_PORT}`,
      },
    },
  ],
});

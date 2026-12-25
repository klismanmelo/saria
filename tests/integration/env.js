import { vi } from "vitest";
import { testDatabaseUrl } from "./test-database.js";

Object.assign(process.env, {
  DATABASE_URL: testDatabaseUrl(),
  APP_URL: "http://localhost:3000",
  BETTER_AUTH_SECRET: "segredo-usado-somente-nos-testes-automaticos",
  SMTP_URL: "memory:",
  EMAIL_FROM: "SArIA <teste@saria.local>",
  AUTH_RATE_LIMIT: "false",
  // Chave de mentira: as chamadas vão para o servidor local de tests/support.
  ANTHROPIC_API_KEY: "chave-de-teste",
  AI_MODEL: "claude-opus-5-6",
  AI_LIMIT_USER_USD: "5",
  AI_LIMIT_PROJECT_USD: "20",
});

// `after` só existe dentro de um pedido do Next.js.
vi.mock("next/server", () => ({ after: (/** @type {unknown} */ task) => (typeof task === "function" ? task() : task) }));

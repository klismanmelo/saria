import { testDatabaseUrl } from "./test-database.js";
import { startFakeAuthFlux } from "../support/fake-authflux.js";

// O teste usa este mesmo servidor por `authflux`, em helpers.js.
const authflux = await startFakeAuthFlux();
Object.assign(globalThis, { authflux });

Object.assign(process.env, {
  DATABASE_URL: testDatabaseUrl(),
  APP_URL: "http://localhost:3000",
  BETTER_AUTH_SECRET: "segredo-usado-somente-nos-testes-automaticos",
  AUTHFLUX_URL: authflux.url,
  AUTHFLUX_CLIENT_ID: "saria",
  AUTHFLUX_CLIENT_SECRET: "segredo-de-teste",
  AUTH_RATE_LIMIT: "false",
  // Chave de mentira: as chamadas vão para o servidor local de tests/support.
  ANTHROPIC_API_KEY: "chave-de-teste",
  AI_MODEL: "claude-opus-5-6",
  AI_LIMIT_USER_USD: "5",
  AI_LIMIT_PROJECT_USD: "20",
});

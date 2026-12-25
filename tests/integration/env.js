import { testDatabaseUrl } from "./test-database.js";

Object.assign(process.env, {
  DATABASE_URL: testDatabaseUrl(),
  APP_URL: "http://localhost:3000",
  BETTER_AUTH_SECRET: "segredo-usado-somente-nos-testes-automaticos",
  SMTP_URL: "memory:",
  EMAIL_FROM: "SArIA <teste@saria.local>",
  AUTH_RATE_LIMIT: "false",
});

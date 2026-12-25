import { existsSync } from "node:fs";

/**
 * Banco separado do de desenvolvimento, porque os testes apagam tudo.
 * Usa TEST_DATABASE_URL ou o DATABASE_URL do .env com o sufixo `_test`.
 */
export function testDatabaseUrl() {
  if (!process.env.TEST_DATABASE_URL && !process.env.DATABASE_URL && existsSync(".env")) {
    process.loadEnvFile(".env");
  }
  const url = new URL(process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? "");
  if (!url.pathname.endsWith("_test")) url.pathname += "_test";
  return url.toString();
}

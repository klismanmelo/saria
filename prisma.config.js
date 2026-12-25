import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

if (!process.env.DATABASE_URL && existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Migrações pedem conexão direta, sem o agrupador que o Neon usa em DATABASE_URL.
  // Sem DATABASE_URL ainda dá para gerar o cliente, como no postinstall.
  datasource: { url: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL ?? "" },
});

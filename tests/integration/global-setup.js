import { execFileSync } from "node:child_process";
import { testDatabaseUrl } from "./test-database.js";

/** `migrate deploy` cria o banco de teste se ele não existir. */
export default function setup() {
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: testDatabaseUrl() },
    stdio: "pipe",
  });
}

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "#src/generated/prisma/client.ts";
import { env } from "#src/lib/env.js";

const globalStore = /** @type {{ sariaDb?: PrismaClient }} */ (globalThis);

/** Uma conexão por processo, preservada entre recargas do desenvolvimento. */
export function db() {
  globalStore.sariaDb ??= new PrismaClient({
    adapter: new PrismaPg({ connectionString: env().DATABASE_URL }),
  });
  return globalStore.sariaDb;
}

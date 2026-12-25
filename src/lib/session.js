import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getActor } from "#src/lib/auth.js";

/** Uma leitura de sessão por página, mesmo com layout e página pedindo. */
export const currentActor = cache(async () => getActor(await headers()));

export async function requireActor() {
  const actor = await currentActor();
  if (!actor) redirect("/entrar");
  return actor;
}

import { redirect } from "next/navigation";
import { currentActor } from "#src/lib/session.js";

/** Quem já entrou não precisa das telas de conta. */
export default async function AccountLayout({ children }) {
  if (await currentActor()) redirect("/projetos");
  return children;
}

import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient();

/**
 * Código de erro que a interface sabe explicar.
 * @param {{ status?: number, code?: string } | null | undefined} error
 */
export function authErrorCode(error) {
  if (!error) return null;
  if (error.status === 429) return "TOO_MANY_REQUESTS";
  if (!error.status) return "NETWORK";
  return error.code ?? "UNEXPECTED";
}

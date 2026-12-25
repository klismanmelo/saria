"use client";

import { useState } from "react";
import { authErrorCode } from "#src/lib/auth-client.js";

/**
 * Estado de um formulário de conta: enviando e erro.
 * @param {(values: Record<string, string>) => Promise<{ error?: any }>} action
 * @param {(values: Record<string, string>) => void} [onSuccess]
 */
export function useSubmit(action, onSuccess) {
  const [state, setState] = useState(
    /** @type {{ pending: boolean, error: string | null, values: Record<string, string> }} */ ({
      pending: false,
      error: null,
      values: {},
    }),
  );
  /** @param {import("react").FormEvent<HTMLFormElement>} event */
  async function onSubmit(event) {
    event.preventDefault();
    const values = /** @type {Record<string, string>} */ (Object.fromEntries(new FormData(event.currentTarget)));
    setState({ pending: true, error: null, values });
    const result = await action(values).catch((error) => ({ error: { status: error?.status } }));
    const error = authErrorCode(result?.error);
    setState({ pending: false, error, values });
    if (!error) onSuccess?.(values);
  }
  return { ...state, onSubmit };
}

"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useToast } from "#src/components/ui/toast.jsx";
import { ApiError, api } from "#src/lib/api-client.js";
import { errorMessage } from "#src/messages/pt-br.js";

/**
 * Chama a API de projetos, atualiza a tela e avisa o resultado.
 * Devolve os dados, ou `undefined` se falhou.
 */
export function useProjectAction() {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState(/** @type {Record<string, string>} */ ({}));

  /**
   * @param {string} path
   * @param {{ method: string, body: unknown, success: string, goTo?: (data: any) => string }} options
   */
  async function run(path, { method, body, success, goTo }) {
    setPending(true);
    setFieldErrors({});
    try {
      const data = await api(path, { method, body });
      startTransition(() => {
        if (goTo) router.push(goTo(data));
        router.refresh();
      });
      toast(success);
      return data ?? {};
    } catch (error) {
      const known = error instanceof ApiError ? error : new ApiError("UNEXPECTED");
      const fields = Object.fromEntries(known.fields.map((field) => [field.path, errorMessage(field.code)]));
      setFieldErrors(fields);
      if (known.fields.length === 0) toast(errorMessage(known.code), "error");
      if (known.code === "UNAUTHENTICATED") router.replace("/entrar");
      return undefined;
    } finally {
      setPending(false);
    }
  }
  return { run, pending: pending || refreshing, fieldErrors };
}

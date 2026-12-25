"use client";

import { useState } from "react";
import { Button } from "#src/components/ui/button.jsx";
import { Notice } from "#src/components/ui/notice.jsx";
import { authClient, authErrorCode } from "#src/lib/auth-client.js";
import { errorMessage, t } from "#src/messages/pt-br.js";

/** Leva ao AuthFlux, que cuida de senha, cadastro e login social. */
export function SignIn({ initialError }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(initialError);

  async function enter() {
    setPending(true);
    setError(null);
    const result = await authClient.signIn
      .social({ provider: "authflux", callbackURL: "/projetos", errorCallbackURL: "/entrar" })
      .catch((failure) => ({ error: { status: failure?.status } }));
    // Sem erro, o navegador já está a caminho do AuthFlux.
    if (!result.error) return;
    setError(authErrorCode(result.error));
    setPending(false);
  }

  return (
    <div className="grid gap-6">
      {error && <Notice tone="error">{errorMessage(error)}</Notice>}
      <Button onClick={enter} loading={pending}>{t.account.enter}</Button>
    </div>
  );
}

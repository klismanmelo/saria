"use client";

import { useState } from "react";
import { TextLink } from "./account-page.jsx";
import { useSubmit } from "./use-submit.js";
import { Button } from "#src/components/ui/button.jsx";
import { Field } from "#src/components/ui/field.jsx";
import { Notice } from "#src/components/ui/notice.jsx";
import { authClient } from "#src/lib/auth-client.js";
import { errorMessage, t } from "#src/messages/pt-br.js";

export function RecoverForm() {
  const [sent, setSent] = useState(false);
  const { pending, error, onSubmit } = useSubmit(
    ({ email }) => authClient.requestPasswordReset({ email, redirectTo: "/redefinir-senha" }),
    () => setSent(true),
  );
  return (
    <div className="grid gap-6">
      {error && <Notice tone="error">{errorMessage(error)}</Notice>}
      {sent ? (
        <Notice tone="ok">{t.account.recoverSent}</Notice>
      ) : (
        <form method="post" onSubmit={onSubmit} className="grid gap-5">
          <Field label={t.account.email} name="email" type="email" autoComplete="email" required />
          <Button type="submit" loading={pending}>{t.account.recoverAction}</Button>
        </form>
      )}
      <p><TextLink href="/entrar">{t.account.backToSignIn}</TextLink></p>
    </div>
  );
}

export function ResetForm({ token }) {
  const [done, setDone] = useState(false);
  const { pending, error, onSubmit } = useSubmit(
    ({ newPassword }) => authClient.resetPassword({ token, newPassword }),
    () => setDone(true),
  );
  if (done) {
    return (
      <div className="grid gap-6">
        <Notice tone="ok"><strong>{t.account.resetDone}.</strong> {t.account.resetDoneBody}</Notice>
        <Button asChild><a href="/entrar">{t.account.signIn}</a></Button>
      </div>
    );
  }
  const passwordError = error?.startsWith("PASSWORD_") ? errorMessage(error) : undefined;
  return (
    <form method="post" onSubmit={onSubmit} className="grid gap-5">
      {error && !passwordError && (
        <Notice tone="error">
          {errorMessage(error)} {error === "INVALID_TOKEN" && <TextLink href="/recuperar-senha">{t.account.resetAgain}</TextLink>}
        </Notice>
      )}
      <Field
        label={t.account.newPassword}
        name="newPassword"
        type="password"
        autoComplete="new-password"
        hint={t.account.passwordHint}
        error={passwordError}
        minLength={10}
        maxLength={128}
        required
      />
      <Button type="submit" loading={pending}>{t.account.resetAction}</Button>
    </form>
  );
}

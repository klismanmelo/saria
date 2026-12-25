"use client";

import { useState } from "react";
import { AccountPage, TextLink } from "./account-page.jsx";
import { ResendForm } from "./resend-form.jsx";
import { useSubmit } from "./use-submit.js";
import { Button } from "#src/components/ui/button.jsx";
import { Field } from "#src/components/ui/field.jsx";
import { Notice } from "#src/components/ui/notice.jsx";
import { authClient } from "#src/lib/auth-client.js";
import { errorMessage, t } from "#src/messages/pt-br.js";

export function SignUpPage() {
  const [sentTo, setSentTo] = useState("");
  const { pending, error, onSubmit } = useSubmit(
    ({ name, email, password }) =>
      authClient.signUp.email({ name: name.trim(), email, password, callbackURL: "/confirmar-email" }),
    ({ email }) => setSentTo(email),
  );
  const passwordError = error?.startsWith("PASSWORD_") ? errorMessage(error) : undefined;

  if (sentTo) {
    return (
      <AccountPage title={t.account.checkInbox} step={1}>
        <div className="grid gap-6">
          <p role="status">{t.account.checkInboxBody} <strong className="break-all">{sentTo}</strong></p>
          <ResendForm email={sentTo} />
          <p><TextLink href="/entrar">{t.account.backToSignIn}</TextLink></p>
        </div>
      </AccountPage>
    );
  }
  return (
    <AccountPage title={t.account.signUp} step={0}>
      <div className="grid gap-6">
        {error && !passwordError && <Notice tone="error">{errorMessage(error)}</Notice>}
        <form method="post" onSubmit={onSubmit} className="grid gap-5">
          <Field label={t.account.name} name="name" autoComplete="name" maxLength={80} pattern=".*\S.*" required />
          <Field label={t.account.email} name="email" type="email" autoComplete="email" required />
          <Field
            label={t.account.password}
            name="password"
            type="password"
            autoComplete="new-password"
            hint={t.account.passwordHint}
            error={passwordError}
            minLength={10}
            maxLength={128}
            required
          />
          <Button type="submit" loading={pending}>{t.account.signUp}</Button>
        </form>
        <p className="text-ink-soft">
          {t.account.toSignIn} <TextLink href="/entrar">{t.account.signIn}</TextLink>
        </p>
      </div>
    </AccountPage>
  );
}

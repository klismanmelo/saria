"use client";

import { useSubmit } from "./use-submit.js";
import { Button } from "#src/components/ui/button.jsx";
import { Field } from "#src/components/ui/field.jsx";
import { Notice } from "#src/components/ui/notice.jsx";
import { useToast } from "#src/components/ui/toast.jsx";
import { authClient } from "#src/lib/auth-client.js";
import { errorMessage, t } from "#src/messages/pt-br.js";

/** Pede um novo link de confirmação. Com `email`, o campo não aparece. */
export function ResendForm({ email }) {
  const toast = useToast();
  const { pending, error, onSubmit } = useSubmit(
    (values) => authClient.sendVerificationEmail({ email: values.email, callbackURL: "/confirmar-email" }),
    () => toast(t.account.resent),
  );
  return (
    <form method="post" onSubmit={onSubmit} className="grid gap-5">
      {error && <Notice tone="error">{errorMessage(error)}</Notice>}
      {email ? (
        <input type="hidden" name="email" value={email} />
      ) : (
        <Field label={t.account.email} name="email" type="email" autoComplete="email" required />
      )}
      <Button type="submit" variant="secondary" loading={pending}>{t.account.resend}</Button>
    </form>
  );
}

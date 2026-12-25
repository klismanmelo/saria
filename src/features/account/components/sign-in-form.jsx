"use client";

import { useRouter } from "next/navigation";
import { TextLink } from "./account-page.jsx";
import { ResendForm } from "./resend-form.jsx";
import { useSubmit } from "./use-submit.js";
import { Button } from "#src/components/ui/button.jsx";
import { Field } from "#src/components/ui/field.jsx";
import { Notice } from "#src/components/ui/notice.jsx";
import { authClient } from "#src/lib/auth-client.js";
import { errorMessage, t } from "#src/messages/pt-br.js";

export function SignInForm() {
  const router = useRouter();
  const { pending, error, values, onSubmit } = useSubmit(
    ({ email, password }) => authClient.signIn.email({ email, password }),
    () => {
      router.replace("/projetos");
      router.refresh();
    },
  );
  return (
    <div className="grid gap-6">
      {error && <Notice tone="error">{errorMessage(error)}</Notice>}
      {error === "EMAIL_NOT_VERIFIED" && <ResendForm email={values.email} />}
      <form method="post" onSubmit={onSubmit} className="grid gap-5">
        <Field label={t.account.email} name="email" type="email" autoComplete="email" required />
        <Field label={t.account.password} name="password" type="password" autoComplete="current-password" required />
        <Button type="submit" loading={pending}>{t.account.signIn}</Button>
      </form>
      <div className="grid gap-2">
        <p><TextLink href="/recuperar-senha">{t.account.forgot}</TextLink></p>
        <p className="text-ink-soft">
          {t.account.toSignUp} <TextLink href="/criar-conta">{t.account.signUp}</TextLink>
        </p>
      </div>
    </div>
  );
}

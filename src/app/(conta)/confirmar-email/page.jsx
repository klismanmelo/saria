import { AccountPage, TextLink } from "#src/features/account/components/account-page.jsx";
import { ResendForm } from "#src/features/account/components/resend-form.jsx";
import { Notice } from "#src/components/ui/notice.jsx";
import { t } from "#src/messages/pt-br.js";

export const metadata = { title: t.account.verifyTitle };

/** Destino do link de confirmação. Com o link válido, o layout já leva aos projetos. */
export default async function Page({ searchParams }) {
  const { error } = await searchParams;
  return (
    <AccountPage title={t.account.verifyTitle} description={t.account.verifyBody} step={1}>
      <div className="grid gap-6">
        {error && <Notice tone="error">{t.account.verifyExpired}</Notice>}
        <ResendForm />
        <p><TextLink href="/entrar">{t.account.backToSignIn}</TextLink></p>
      </div>
    </AccountPage>
  );
}

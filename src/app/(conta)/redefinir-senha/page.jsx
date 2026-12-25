import { AccountPage, TextLink } from "#src/features/account/components/account-page.jsx";
import { ResetForm } from "#src/features/account/components/password-forms.jsx";
import { Notice } from "#src/components/ui/notice.jsx";
import { t } from "#src/messages/pt-br.js";

export const metadata = { title: t.account.resetTitle, referrer: "no-referrer" };

export default async function Page({ searchParams }) {
  const { token } = await searchParams;
  return (
    <AccountPage title={t.account.resetTitle} step={2}>
      {typeof token === "string" ? (
        <ResetForm token={token} />
      ) : (
        <div className="grid gap-6">
          <Notice tone="error">{t.account.resetInvalid}</Notice>
          <p><TextLink href="/recuperar-senha">{t.account.resetAgain}</TextLink></p>
        </div>
      )}
    </AccountPage>
  );
}

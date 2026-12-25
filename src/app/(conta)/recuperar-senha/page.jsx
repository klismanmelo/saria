import { AccountPage } from "#src/features/account/components/account-page.jsx";
import { RecoverForm } from "#src/features/account/components/password-forms.jsx";
import { t } from "#src/messages/pt-br.js";

export const metadata = { title: t.account.recoverTitle };

export default function Page() {
  return (
    <AccountPage title={t.account.recoverTitle} description={t.account.recoverBody} step={2}>
      <RecoverForm />
    </AccountPage>
  );
}

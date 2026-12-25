import { AccountPage } from "#src/features/account/components/account-page.jsx";
import { SignInForm } from "#src/features/account/components/sign-in-form.jsx";
import { t } from "#src/messages/pt-br.js";

export const metadata = { title: t.account.signIn };

export default function Page() {
  return <AccountPage title={t.account.signIn} step={2}><SignInForm /></AccountPage>;
}

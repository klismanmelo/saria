import { AccountPage } from "#src/features/account/components/account-page.jsx";
import { SignIn } from "#src/features/account/components/sign-in.jsx";
import { t } from "#src/messages/pt-br.js";

export const metadata = { title: t.account.signIn };

export default async function Page({ searchParams }) {
  const { error } = await searchParams;
  // O endereço traz o código da biblioteca. Só um deles tem explicação própria.
  const code = error && (error === "account_not_linked" ? "ACCOUNT_NOT_LINKED" : "SIGN_IN_FAILED");
  return (
    <AccountPage title={t.account.signIn} description={t.account.signInBody} step={0}>
      <SignIn initialError={code} />
    </AccountPage>
  );
}

import Link from "next/link";
import { AccountPath } from "./account-path.jsx";
import { Wordmark } from "#src/components/ui/wordmark.jsx";

export function AccountPage({ title, description, step, children }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(28rem,2fr)_3fr]">
      <main className="flex flex-col px-6 py-8 sm:px-12">
        <Link href="/" className="self-start rounded-control"><Wordmark /></Link>
        <div className="my-auto w-full max-w-sm py-12">
          <h1 className="text-title">{title}</h1>
          {description && <p className="mt-2 text-ink-soft">{description}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </main>
      <AccountPath step={step} />
    </div>
  );
}

export const TextLink = (props) => (
  <Link className="rounded-control font-medium text-accent-ink underline underline-offset-4" {...props} />
);

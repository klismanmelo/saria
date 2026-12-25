import Link from "next/link";
import { Button } from "#src/components/ui/button.jsx";
import { EmptyState } from "#src/components/ui/empty-state.jsx";
import { t } from "#src/messages/pt-br.js";

export const metadata = { title: t.common.notFoundTitle };

export default function NotFound() {
  return (
    <main className="px-6 py-8 sm:px-10">
      <EmptyState
        title={t.common.notFoundTitle}
        action={<Button asChild><Link href="/projetos">{t.common.toProjects}</Link></Button>}
      >
        {t.common.notFoundBody}
      </EmptyState>
    </main>
  );
}

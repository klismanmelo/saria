"use client";

import { Button } from "#src/components/ui/button.jsx";
import { EmptyState } from "#src/components/ui/empty-state.jsx";
import { t } from "#src/messages/pt-br.js";

export default function ErrorPage({ reset }) {
  return (
    <main className="px-6 py-8 sm:px-10" role="alert">
      <EmptyState title={t.common.errorTitle} action={<Button onClick={reset}>{t.common.retry}</Button>}>
        {t.common.errorBody}
      </EmptyState>
    </main>
  );
}

"use client";

import { Copy, Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "#src/components/ui/button.jsx";
import { DateTime } from "#src/components/ui/date-time.jsx";
import { Dialog } from "#src/components/ui/dialog.jsx";
import { Field } from "#src/components/ui/field.jsx";
import { useToast } from "#src/components/ui/toast.jsx";
import { useApiAction } from "#src/lib/use-api-action.js";
import { t } from "#src/messages/pt-br.js";

const text = t.claude;

function Command({ children }) {
  // Rola na horizontal, então precisa receber foco pelo teclado.
  return <pre tabIndex={0} className="mt-3 overflow-x-auto rounded-control border border-line bg-panel p-3 text-sm"><code>{children}</code></pre>;
}

export function ConnectClaude({ keys, appUrl }) {
  const [dialog, setDialog] = useState(/** @type {{ kind: "create" | "ready" | "revoke", key?: any } | null} */ (null));
  const { run, pending, fieldErrors } = useApiAction();
  const toast = useToast();
  const close = () => setDialog(null);

  async function create(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    const created = await run("/api/access-keys", { method: "POST", body });
    if (created) setDialog({ kind: "ready", key: created.key });
  }
  async function revoke() {
    if (await run(`/api/access-keys/${dialog.key.id}`, { method: "DELETE", success: text.revoked })) close();
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(dialog.key);
      toast(text.copied);
    } catch {
      toast(text.copyFailed, "error");
    }
  }

  return (
    <div className="grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-10">
      <div>
        <h1 className="text-title">{text.title}</h1>
        <p className="mt-3">{text.intro}</p>
      </div>
      <section aria-labelledby="chaves">
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
          <h2 id="chaves" className="text-heading">{text.keys}</h2>
          <Button onClick={() => setDialog({ kind: "create" })}><Plus aria-hidden className="size-4" />{text.create}</Button>
        </div>
        <p className="mt-1 text-ink-soft">{text.keysHint}</p>
        {keys.length === 0 ? (
          <p className="mt-3 border border-dashed border-control p-6">{text.empty}</p>
        ) : (
          <ul className="mt-3 border-t border-line">
            {keys.map((key) => (
              <li key={key.id} className="flex items-center gap-3 border-b border-line py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{key.name}</p>
                  <p className="text-sm text-ink-soft">
                    {text.created} <DateTime value={key.createdAt} />.{" "}
                    {key.lastUsedAt ? <>{text.used} <DateTime value={key.lastUsedAt} time />.</> : `${text.unused}.`}
                  </p>
                </div>
                <Button variant="secondary" title={`${text.revoke}: ${key.name}`} onClick={() => setDialog({ kind: "revoke", key })}>{text.revoke}</Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h2 className="text-heading">{text.app}</h2>
        <ol className="mt-3 grid list-decimal gap-2 pl-5">
          {text.appSteps.map((step) => <li key={step}>{step}</li>)}
        </ol>
        <Command>npm run claude:install</Command>
      </section>
      <section>
        <h2 className="text-heading">{text.code}</h2>
        <p className="mt-3">{text.codeHint}</p>
        <Command>{`claude mcp add --scope user --transport http saria ${appUrl}/api/mcp --header "Authorization: Bearer SUA_CHAVE"`}</Command>
        <p className="mt-6">{text.ask}</p>
      </section>

      <Dialog open={dialog?.kind === "create"} onOpenChange={close} title={text.createTitle}>
        <form method="post" onSubmit={create} className="grid gap-5">
          <Field label={text.name} name="name" hint={text.nameHint} error={fieldErrors.name} maxLength={80} autoComplete="off" required />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={close}>{t.common.cancel}</Button>
            <Button type="submit" loading={pending}>{text.create}</Button>
          </div>
        </form>
      </Dialog>
      {/* Só fecha pelo botão: a chave não aparece de novo. */}
      <Dialog open={dialog?.kind === "ready"} onOpenChange={() => {}} closable={false} title={text.readyTitle} description={text.readyBody}>
        <Field label={text.key} value={dialog?.kind === "ready" ? dialog.key : ""} readOnly onFocus={(event) => event.target.select()} />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>{text.done}</Button>
          <Button onClick={copy}><Copy aria-hidden className="size-4" />{text.copy}</Button>
        </div>
      </Dialog>
      <Dialog open={dialog?.kind === "revoke"} onOpenChange={close} title={text.revokeTitle} description={dialog?.kind === "revoke" && text.revokeBody(dialog.key.name)}>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>{t.common.cancel}</Button>
          <Button variant="danger" loading={pending} onClick={revoke}>{text.revoke}</Button>
        </div>
      </Dialog>
    </div>
  );
}

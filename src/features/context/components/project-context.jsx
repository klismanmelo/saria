"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "#src/components/ui/button.jsx";
import { Dialog } from "#src/components/ui/dialog.jsx";
import { Field, SelectField } from "#src/components/ui/field.jsx";
import { IconButton } from "#src/components/ui/icon-button.jsx";
import { CONTEXT_KINDS, CONTEXT_TEXT_MAX } from "#src/domain/context/context.js";
import { useApiAction } from "#src/lib/use-api-action.js";
import { t } from "#src/messages/pt-br.js";

const text = t.context;

/** Requisitos, restrições e decisões que a IA recebe em toda conversa. */
export function ProjectContext({ projectId, items, editable }) {
  const [form, setForm] = useState(/** @type {{ item?: { id: string, kind: string, text: string } } | null} */ (null));
  const { run, pending, fieldErrors } = useApiAction();
  const base = `/api/projects/${projectId}/context`;
  const close = () => setForm(null);

  async function save(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    const { item } = form ?? {};
    if (await run(item ? `${base}/${item.id}` : base, { method: item ? "PATCH" : "POST", body })) close();
  }
  const add = <Button variant="secondary" onClick={() => setForm({})}><Plus aria-hidden className="size-4" />{text.add}</Button>;

  return (
    <section aria-labelledby="contexto">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
        <h2 id="contexto" className="text-heading">{text.title}</h2>
        {editable && items.length > 0 && add}
      </div>
      {items.length === 0 ? (
        <div className="mt-3 grid justify-items-start gap-3 border border-dashed border-control p-6">
          <p className="max-w-md text-ink-soft">{editable ? text.empty : text.readOnlyEmpty}</p>
          {editable && add}
        </div>
      ) : (
        <>
          <p className="mt-1 text-ink-soft">{text.hint}</p>
          {CONTEXT_KINDS.map((kind) => {
            const group = items.filter((item) => item.kind === kind);
            if (group.length === 0) return null;
            return (
              <div key={kind} className="mt-4">
                <h3 className="font-semibold">{text.groups[kind]}</h3>
                <ul className="mt-1 border-t border-line">
                  {group.map((item) => (
                    <li key={item.id} className="flex items-start gap-1 border-b border-line py-1.5">
                      <p className="min-w-0 flex-1 py-1.5 break-words whitespace-pre-line">{item.text}</p>
                      {editable && (
                        <>
                          <IconButton label={`${text.edit}: ${item.text}`} icon={Pencil} onClick={() => setForm({ item })} />
                          <IconButton label={`${text.remove}: ${item.text}`} icon={Trash2} disabled={pending} onClick={() => run(`${base}/${item.id}`, { method: "DELETE" })} />
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </>
      )}
      <Dialog open={form !== null} onOpenChange={close} title={form?.item ? text.editTitle : text.addTitle}>
        <form method="post" onSubmit={save} className="grid gap-5">
          <SelectField label={text.kind} name="kind" defaultValue={form?.item?.kind ?? "REQUIREMENT"} options={CONTEXT_KINDS.map((kind) => [kind, text.kinds[kind]])} />
          <Field label={text.text} name="text" hint={text.textHint} error={fieldErrors.text} defaultValue={form?.item?.text} maxLength={CONTEXT_TEXT_MAX} multiline required />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={close}>{t.common.cancel}</Button>
            <Button type="submit" loading={pending}>{text.save}</Button>
          </div>
        </form>
      </Dialog>
    </section>
  );
}

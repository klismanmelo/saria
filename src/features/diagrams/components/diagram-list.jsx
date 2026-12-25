"use client";

import { Copy, Ellipsis, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { CreateDiagram } from "./create-diagram.jsx";
import { TypeIcon } from "./type-icon.jsx";
import { Button } from "#src/components/ui/button.jsx";
import { DateTime } from "#src/components/ui/date-time.jsx";
import { Dialog } from "#src/components/ui/dialog.jsx";
import { EmptyState } from "#src/components/ui/empty-state.jsx";
import { Field } from "#src/components/ui/field.jsx";
import { Menu, MenuItem } from "#src/components/ui/menu.jsx";
import { useToast } from "#src/components/ui/toast.jsx";
import { DIAGRAM_NAME_MAX } from "#src/domain/diagrams/schema.js";
import { api } from "#src/lib/api-client.js";
import { useApiAction } from "#src/lib/use-api-action.js";
import { errorMessage, t } from "#src/messages/pt-br.js";

const text = t.diagram;

export function DiagramList({ projectId, diagrams, editable }) {
  const [dialog, setDialog] = useState(/** @type {{ kind: "rename" | "delete", diagram: any } | null} */ (null));
  const { run, pending, fieldErrors } = useApiAction();
  const toast = useToast();
  const base = `/api/projects/${projectId}/diagrams`;
  const close = () => setDialog(null);

  async function duplicate({ id, name, type }) {
    let content;
    try {
      ({ content } = (await api(`${base}/${id}`)).diagram);
    } catch (error) {
      return toast(errorMessage(error.code), "error");
    }
    await run(base, { method: "POST", body: { name: text.copyOf(name), type, content }, success: text.duplicated });
  }
  async function rename(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    if (await run(`${base}/${dialog.diagram.id}`, { method: "PATCH", body, success: text.renamed })) close();
  }
  async function remove() {
    if (await run(`${base}/${dialog.diagram.id}`, { method: "DELETE", success: text.deleted })) close();
  }

  return (
    <section aria-labelledby="diagramas">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
        <h2 id="diagramas" className="text-heading">{text.title}</h2>
        {editable && diagrams.length > 0 && <CreateDiagram projectId={projectId} />}
      </div>
      {diagrams.length === 0 ? (
        <div className="mt-3 grid justify-items-start gap-3 border border-dashed border-control p-6">
          <p className="font-medium">{text.emptyTitle}</p>
          <p className="max-w-md text-ink-soft">{editable ? text.emptyBody : text.readOnlyEmpty}</p>
          {editable && <CreateDiagram projectId={projectId} />}
        </div>
      ) : (
        <ul className="mt-3 border-t border-line">
          {diagrams.map((diagram) => (
            <li key={diagram.id} className="relative flex items-center gap-3 border-b border-line py-2.5 pr-1 pl-2 hover:bg-panel">
              <TypeIcon type={diagram.type} className="text-ink-soft" />
              <div className="min-w-0 flex-1">
                <Link href={`/projetos/${projectId}/diagramas/${diagram.id}`} className="block truncate font-medium after:absolute after:inset-0">{diagram.name}</Link>
                <p className="text-sm text-ink-soft">{text.types[diagram.type].name}</p>
              </div>
              <p className="shrink-0 text-sm text-ink-soft max-sm:hidden"><span className="sr-only">{text.updated} </span><DateTime value={diagram.updatedAt} time /></p>
              {editable && (
                <Menu
                  align="end"
                  trigger={<Button variant="ghost" size="icon" className="relative z-10" aria-label={`${text.options}: ${diagram.name}`}><Ellipsis aria-hidden className="size-4.5" /></Button>}
                >
                  <MenuItem icon={Pencil} onSelect={() => setDialog({ kind: "rename", diagram })}>{text.rename}</MenuItem>
                  <MenuItem icon={Copy} onSelect={() => duplicate(diagram)}>{text.duplicate}</MenuItem>
                  <MenuItem icon={Trash2} onSelect={() => setDialog({ kind: "delete", diagram })}>{text.delete}</MenuItem>
                </Menu>
              )}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={dialog?.kind === "rename"} onOpenChange={close} title={text.renameTitle}>
        <form method="post" onSubmit={rename} className="grid gap-5">
          <Field label={text.name} name="name" defaultValue={dialog?.diagram.name} error={fieldErrors.name} maxLength={DIAGRAM_NAME_MAX} autoComplete="off" required />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={close}>{t.common.cancel}</Button>
            <Button type="submit" loading={pending}>{text.rename}</Button>
          </div>
        </form>
      </Dialog>
      <Dialog open={dialog?.kind === "delete"} onOpenChange={close} title={text.deleteTitle} description={dialog && text.deleteBody(dialog.diagram.name)}>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>{t.common.cancel}</Button>
          <Button variant="danger" loading={pending} onClick={remove}>{text.delete}</Button>
        </div>
      </Dialog>
    </section>
  );
}

"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { TypeIcon } from "./type-icon.jsx";
import { Button } from "#src/components/ui/button.jsx";
import { Dialog } from "#src/components/ui/dialog.jsx";
import { Field } from "#src/components/ui/field.jsx";
import { DIAGRAM_NAME_MAX } from "#src/domain/diagrams/schema.js";
import { DIAGRAM_TYPES } from "#src/domain/diagrams/types.js";
import { useApiAction } from "#src/lib/use-api-action.js";
import { t } from "#src/messages/pt-br.js";

const text = t.diagram;

export function CreateDiagram({ projectId }) {
  const [open, setOpen] = useState(false);
  const { run, pending, fieldErrors } = useApiAction();

  async function onSubmit(event) {
    event.preventDefault();
    const created = await run(`/api/projects/${projectId}/diagrams`, {
      method: "POST",
      body: Object.fromEntries(new FormData(event.currentTarget)),
      goTo: ({ diagram }) => `/projetos/${projectId}/diagramas/${diagram.id}`,
    });
    if (created) setOpen(false);
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}><Plus aria-hidden className="size-4" />{text.create}</Button>
      <Dialog open={open} onOpenChange={setOpen} title={text.createTitle}>
        <form method="post" onSubmit={onSubmit} className="grid gap-5">
          <Field label={text.name} name="name" hint={text.nameHint} error={fieldErrors.name} maxLength={DIAGRAM_NAME_MAX} autoComplete="off" required />
          <fieldset>
            <legend className="mb-1.5 font-medium">{text.type}</legend>
            <div className="grid">
              {DIAGRAM_TYPES.map((type, i) => (
                <label key={type} className="flex cursor-pointer items-center gap-3 rounded-control border border-transparent px-3 py-2 hover:bg-raised has-checked:border-accent-ink has-checked:bg-raised has-focus-visible:outline-2 has-focus-visible:outline-accent-ink">
                  <input type="radio" name="type" value={type} defaultChecked={i === 0} className="sr-only" />
                  <TypeIcon type={type} className="text-accent-ink" />
                  <span>
                    <span className="block font-medium">{text.types[type].name}</span>
                    <span className="block text-sm text-ink-soft">{text.types[type].hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" loading={pending}>{text.create}</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

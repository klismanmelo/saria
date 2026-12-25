"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { useProjectAction } from "./use-project-action.js";
import { Button } from "#src/components/ui/button.jsx";
import { Dialog } from "#src/components/ui/dialog.jsx";
import { Field } from "#src/components/ui/field.jsx";
import { t } from "#src/messages/pt-br.js";

export function CreateProject() {
  const [open, setOpen] = useState(false);
  const { run, pending, fieldErrors } = useProjectAction();

  async function onSubmit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    const created = await run("/api/projects", {
      method: "POST",
      body,
      success: t.project.created,
      goTo: ({ project }) => `/projetos/${project.id}`,
    });
    if (created) setOpen(false);
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}><Plus aria-hidden className="size-4" />{t.project.create}</Button>
      <Dialog open={open} onOpenChange={setOpen} title={t.project.createTitle}>
        <form method="post" onSubmit={onSubmit} className="grid gap-5">
          <Field label={t.project.name} name="name" hint={t.project.nameHint} error={fieldErrors.name} maxLength={80} autoComplete="off" required />
          <Field label={t.project.description} name="description" hint={t.project.descriptionHint} error={fieldErrors.description} maxLength={500} multiline />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" loading={pending}>{t.project.create}</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

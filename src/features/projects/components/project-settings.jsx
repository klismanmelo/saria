"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useProjectAction } from "./use-project-action.js";
import { Button } from "#src/components/ui/button.jsx";
import { Dialog } from "#src/components/ui/dialog.jsx";
import { Field } from "#src/components/ui/field.jsx";
import { t } from "#src/messages/pt-br.js";

function Section({ title, body, children }) {
  return (
    <section className="grid gap-4 border-t border-line py-8 md:grid-cols-[14rem_1fr] md:gap-10">
      <div>
        <h2 className="text-heading">{title}</h2>
        {body && <p className="mt-1 text-sm text-ink-soft">{body}</p>}
      </div>
      <div className="max-w-lg">{children}</div>
    </section>
  );
}

function General({ project }) {
  const { run, pending, fieldErrors } = useProjectAction();
  function onSubmit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    run(`/api/projects/${project.id}`, { method: "PATCH", body, success: t.project.saved });
  }
  return (
    <form method="post" onSubmit={onSubmit} className="grid gap-5">
      <Field label={t.project.name} name="name" defaultValue={project.name} error={fieldErrors.name} maxLength={80} autoComplete="off" required />
      <Field label={t.project.description} name="description" defaultValue={project.description} error={fieldErrors.description} maxLength={500} multiline />
      <Button type="submit" loading={pending} className="justify-self-start">{t.project.save}</Button>
    </form>
  );
}

function Archive({ project }) {
  const { run, pending } = useProjectAction();
  const archived = Boolean(project.archivedAt);
  const toggle = () =>
    run(`/api/projects/${project.id}`, {
      method: "PATCH",
      body: { archived: !archived },
      success: archived ? t.project.restoredDone : t.project.archivedDone,
    });
  return (
    <Button variant="secondary" onClick={toggle} loading={pending}>
      {archived ? t.project.restore : t.project.archive}
    </Button>
  );
}

function Delete({ project }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const { run, pending } = useProjectAction();
  function onSubmit(event) {
    event.preventDefault();
    run(`/api/projects/${project.id}`, {
      method: "DELETE",
      body: { confirmName: typed },
      success: t.project.deletedDone,
      goTo: () => "/projetos",
    });
  }
  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>{t.project.delete}</Button>
      <Dialog
        open={open}
        onOpenChange={(next) => { setOpen(next); setTyped(""); }}
        title={`${t.project.deleteTitle}: ${project.name}`}
        description={t.project.deleteBody}
      >
        <form method="post" onSubmit={onSubmit} className="grid gap-5">
          <Field label={t.project.deleteConfirm} value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" variant="danger" loading={pending} disabled={typed.trim() !== project.name}>{t.project.delete}</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

export function ProjectSettings({ project }) {
  const archived = Boolean(project.archivedAt);
  return (
    <div className="max-w-4xl">
      <Link href={`/projetos/${project.id}`} className="inline-flex items-center gap-2 rounded-control text-ink-soft hover:text-ink">
        <ArrowLeft aria-hidden className="size-4" />{t.project.back}
      </Link>
      <h1 className="mt-3 mb-8 text-title">{t.project.settings}</h1>
      <Section title={t.project.general}><General key={project.updatedAt} project={project} /></Section>
      <Section
        title={archived ? t.project.restoreTitle : t.project.archiveTitle}
        body={archived ? t.project.restoreBody : t.project.archiveBody}
      >
        <Archive project={project} />
      </Section>
      <Section title={t.project.deleteTitle} body={t.project.deleteBody}><Delete project={project} /></Section>
    </div>
  );
}

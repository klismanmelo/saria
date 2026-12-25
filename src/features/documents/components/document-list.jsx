"use client";

import { Download, Ellipsis, FileText, LoaderCircle, Pencil, RotateCw, Trash2, TriangleAlert, Upload } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { DocumentSearch } from "./document-search.jsx";
import { RefreshWhile } from "./refresh-while.jsx";
import { Button } from "#src/components/ui/button.jsx";
import { DateTime } from "#src/components/ui/date-time.jsx";
import { Dialog } from "#src/components/ui/dialog.jsx";
import { Field } from "#src/components/ui/field.jsx";
import { Menu, MenuItem } from "#src/components/ui/menu.jsx";
import { DOCUMENT_ACCEPT, DOCUMENT_BYTES_MAX } from "#src/domain/documents/document.js";
import { useApiAction } from "#src/lib/use-api-action.js";
import { t } from "#src/messages/pt-br.js";

const text = t.document;
const ICONS = { PROCESSING: LoaderCircle, READY: FileText, FAILED: TriangleAlert };

export function DocumentList({ projectId, documents, editable }) {
  const [dialog, setDialog] = useState(/** @type {{ kind: "upload" | "edit" | "delete", document?: any } | null} */ (null));
  const { run, pending, fieldErrors } = useApiAction();
  const base = `/api/projects/${projectId}/documents`;
  const close = () => setDialog(null);

  async function edit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    if (await run(`${base}/${dialog.document.id}`, { method: "PATCH", body, success: text.saved })) close();
  }
  async function remove() {
    if (await run(`${base}/${dialog.document.id}`, { method: "DELETE", success: text.deleted })) close();
  }
  const upload = <Button variant="secondary" onClick={() => setDialog({ kind: "upload" })}><Upload aria-hidden className="size-4" />{text.upload}</Button>;

  return (
    <section aria-labelledby="documentos">
      <RefreshWhile active={documents.some(({ status }) => status === "PROCESSING")} />
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
        <h2 id="documentos" className="text-heading">{text.title}</h2>
        {editable && documents.length > 0 && upload}
      </div>
      {documents.length === 0 ? (
        <div className="mt-3 grid justify-items-start gap-3 border border-dashed border-control p-6">
          <p className="max-w-md text-ink-soft">{editable ? text.empty : text.readOnlyEmpty}</p>
          {editable && upload}
        </div>
      ) : (
        <>
          {documents.some(({ status }) => status === "READY") && <DocumentSearch projectId={projectId} />}
          <ul className="mt-3 border-t border-line">
            {documents.map((document) => {
              const { id, name, description, type, status, failure, createdAt } = document;
              const Icon = ICONS[status];
              return (
                <li key={id} className="relative flex items-start gap-3 border-b border-line py-2.5 pr-1 pl-2 hover:bg-panel">
                  <Icon aria-hidden className={`mt-0.5 size-5 shrink-0 ${status === "FAILED" ? "text-removed" : "text-ink-soft"} ${status === "PROCESSING" ? "animate-spin" : ""}`} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/projetos/${projectId}/documentos/${id}`} className="block truncate font-medium after:absolute after:inset-0">{name}</Link>
                    {description && <p className="break-words">{description}</p>}
                    <p className="text-sm text-ink-soft">
                      {text.types[type]}, <DateTime value={createdAt} />{status === "PROCESSING" && <>. {text.processing}</>}
                    </p>
                    {status === "FAILED" && <p className="text-sm text-removed">{text.failures[failure]}</p>}
                  </div>
                  <Menu
                    align="end"
                    trigger={<Button variant="ghost" size="icon" className="relative z-10" aria-label={`${text.options}: ${name}`}><Ellipsis aria-hidden className="size-4.5" /></Button>}
                  >
                    {editable && status === "FAILED" && <MenuItem icon={RotateCw} onSelect={() => run(`${base}/${id}/process`, { method: "POST" })}>{text.retry}</MenuItem>}
                    <MenuItem icon={Download} onSelect={() => window.location.assign(`${base}/${id}/file`)}>{text.download}</MenuItem>
                    {editable && <MenuItem icon={Pencil} onSelect={() => setDialog({ kind: "edit", document })}>{text.edit}</MenuItem>}
                    {editable && <MenuItem icon={Trash2} onSelect={() => setDialog({ kind: "delete", document })}>{text.delete}</MenuItem>}
                  </Menu>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <Dialog open={dialog?.kind === "upload"} onOpenChange={close} title={text.upload}>
        <UploadForm base={base} onDone={close} />
      </Dialog>
      <Dialog open={dialog?.kind === "edit"} onOpenChange={close} title={text.editTitle}>
        <form method="post" onSubmit={edit} className="grid gap-5">
          <Details name={dialog?.document?.name} description={dialog?.document?.description} errors={fieldErrors} />
          <Actions onCancel={close} pending={pending} label={text.save} />
        </form>
      </Dialog>
      <Dialog open={dialog?.kind === "delete"} onOpenChange={close} title={text.deleteTitle} description={dialog?.kind === "delete" && text.deleteBody(dialog.document.name)}>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>{t.common.cancel}</Button>
          <Button variant="danger" loading={pending} onClick={remove}>{text.delete}</Button>
        </div>
      </Dialog>
    </section>
  );
}

function UploadForm({ base, onDone }) {
  const { run, pending, fieldErrors } = useApiAction();
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  function choose(event) {
    const file = event.target.files[0];
    setError(file?.size > DOCUMENT_BYTES_MAX ? t.errors.DOCUMENT_TOO_LARGE : "");
    if (file) setName(file.name.replace(/\.[^.]+$/, "").slice(0, 80));
  }
  async function send(event) {
    event.preventDefault();
    if (error) return;
    if (await run(base, { method: "POST", body: new FormData(event.currentTarget), success: text.uploaded })) onDone();
  }
  return (
    <form method="post" onSubmit={send} className="grid gap-5">
      <Field
        label={text.file}
        name="file"
        type="file"
        accept={DOCUMENT_ACCEPT}
        hint={text.fileHint}
        error={error}
        onChange={choose}
        required
        className="[&_input]:py-1.5 [&_input]:pl-1.5 [&_input]:file:mr-3 [&_input]:file:h-6.5 [&_input]:file:rounded-control [&_input]:file:border-0 [&_input]:file:bg-raised [&_input]:file:px-2.5 [&_input]:file:font-semibold [&_input]:file:text-ink"
      />
      <Details name={name} onName={setName} errors={fieldErrors} />
      <Actions onCancel={onDone} pending={pending} label={text.upload} />
    </form>
  );
}

/** Com `onName`, quem usa controla o nome. */
function Details({ name, onName = undefined, description = "", errors }) {
  const value = onName ? { value: name, onChange: (event) => onName(event.target.value) } : { defaultValue: name };
  return (
    <>
      <Field label={text.name} name="name" error={errors.name} maxLength={80} autoComplete="off" required {...value} />
      <Field label={text.description} name="description" hint={text.descriptionHint} error={errors.description} defaultValue={description} maxLength={500} multiline />
    </>
  );
}

function Actions({ onCancel, pending, label }) {
  return (
    <div className="flex justify-end gap-2">
      <Button variant="ghost" onClick={onCancel}>{t.common.cancel}</Button>
      <Button type="submit" loading={pending}>{label}</Button>
    </div>
  );
}

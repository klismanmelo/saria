"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "#src/components/ui/button.jsx";
import { DateTime } from "#src/components/ui/date-time.jsx";
import { Dialog } from "#src/components/ui/dialog.jsx";
import { Field } from "#src/components/ui/field.jsx";
import { Notice } from "#src/components/ui/notice.jsx";
import { Skeleton } from "#src/components/ui/skeleton.jsx";
import { useToast } from "#src/components/ui/toast.jsx";
import { DIAGRAM_NAME_MAX } from "#src/domain/diagrams/schema.js";
import { svgDataUrl, toSvg } from "#src/features/diagrams/export.js";
import { api } from "#src/lib/api-client.js";
import { cn } from "#src/lib/cn.js";
import { errorMessage, t } from "#src/messages/pt-br.js";

const text = t.diagram.versions;

/** `beforeUse` termina o salvamento em curso; `onRestored` recarrega o editor. */
export function VersionsDialog({ open, onOpenChange, url, editable, beforeUse, onRestored }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={text.title} wide>
      {open && <Versions {...{ url, editable, beforeUse, onRestored }} />}
    </Dialog>
  );
}

function Versions({ url, editable, beforeUse, onRestored }) {
  const toast = useToast();
  const [versions, setVersions] = useState(/** @type {any[] | null} */ (null));
  const [error, setError] = useState(/** @type {string | null} */ (null));
  const [shown, setShown] = useState(/** @type {{ id: string, image: string | null } | null} */ (null));
  const [selected, setSelected] = useState(/** @type {string | null} */ (null));
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");

  const load = useCallback(async () => {
    setError(null);
    try {
      setVersions((await api(`${url}/versions`)).versions);
    } catch (failure) {
      setError(failure.code);
    }
  }, [url]);
  useEffect(() => void load(), [load]);

  async function show(id) {
    setSelected(id);
    try {
      const { version } = await api(`${url}/versions/${id}`);
      const image = version.content.nodes.length ? svgDataUrl((await toSvg(version.content, text.preview)).svg) : null;
      setShown({ id, image });
    } catch (failure) {
      toast(errorMessage(failure.code), "error");
    }
  }

  async function run(action) {
    setBusy(true);
    try {
      const revision = await beforeUse();
      await action(revision);
    } catch (failure) {
      toast(errorMessage(failure.code), "error");
    } finally {
      setBusy(false);
    }
  }

  const save = (event) => {
    event.preventDefault();
    void run(async () => {
      await api(`${url}/versions`, { method: "POST", body: { name } });
      setName("");
      await load();
    });
  };
  const restore = () =>
    run(async (revision) => {
      await api(`${url}/versions/${selected}`, { method: "POST", body: { revision } });
      toast(text.restored);
      onRestored();
    });

  return (
    <div className="grid gap-5">
      {editable && (
        <form method="post" onSubmit={save} className="flex items-end gap-2">
          <Field className="flex-1" label={text.name} value={name} onChange={(event) => setName(event.target.value)} maxLength={DIAGRAM_NAME_MAX} required />
          <Button type="submit" variant="secondary" disabled={busy}>{text.save}</Button>
        </form>
      )}
      {error && <Notice tone="error">{errorMessage(error)} <button type="button" className="underline" onClick={load}>{t.common.retry}</button></Notice>}
      {!versions && !error && <Skeleton className="h-40" />}
      {versions?.length === 0 && <p className="text-ink-soft">{text.empty}</p>}
      {versions && versions.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-[14rem_1fr]">
          <ul className="grid max-h-80 content-start gap-0.5 overflow-y-auto border-line max-sm:max-h-44 sm:border-r sm:pr-3">
            {versions.map((version) => (
              <li key={version.id}>
                <button
                  type="button"
                  aria-pressed={selected === version.id}
                  onClick={() => show(version.id)}
                  className={cn("w-full rounded-control px-2.5 py-1.5 text-left hover:bg-raised", selected === version.id && "bg-raised shadow-[inset_3px_0_0_var(--accent)]")}
                >
                  <span className="block truncate font-medium">{version.name ?? text.reasons[version.reason]}</span>
                  <span className="block text-sm text-ink-soft"><DateTime value={version.createdAt} time />{version.author && `, ${version.author.name}`}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="grid content-start gap-3">
            <div className="grid h-72 place-items-center overflow-hidden rounded-control border border-line bg-white p-2 text-[#465966]">
              {!selected && <p>{text.select}</p>}
              {selected && shown?.id !== selected && <p role="status">{t.workspace.loading}</p>}
              {selected && shown?.id === selected && (shown.image
                // eslint-disable-next-line @next/next/no-img-element -- imagem gerada no navegador
                ? <img src={shown.image} alt={text.preview} className="max-h-full max-w-full object-contain" />
                : <p>{text.emptyVersion}</p>)}
            </div>
            {editable && <Button className="justify-self-end" disabled={!selected} loading={busy} onClick={restore}>{text.restore}</Button>}
          </div>
        </div>
      )}
    </div>
  );
}

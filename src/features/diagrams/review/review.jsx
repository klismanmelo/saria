"use client";

import { ReactFlowProvider, useReactFlow } from "@xyflow/react";
import { Scan, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { describeItems } from "./describe.js";
import { Button } from "#src/components/ui/button.jsx";
import { IconButton } from "#src/components/ui/icon-button.jsx";
import { Notice } from "#src/components/ui/notice.jsx";
import { useToast } from "#src/components/ui/toast.jsx";
import { acceptedItems, compare, itemsOf } from "#src/domain/diagrams/proposal.js";
import { DomainError } from "#src/domain/errors.js";
import { Canvas } from "#src/features/diagrams/editor/canvas.jsx";
import { EditorContext, useEditorState } from "#src/features/diagrams/editor/context.js";
import { MARKS } from "#src/features/diagrams/editor/marks.jsx";
import { createEditorStore } from "#src/features/diagrams/editor/store.js";
import { planProposal } from "#src/features/diagrams/plan.js";
import { sceneOf } from "#src/features/diagrams/svg.js";
import { api } from "#src/lib/api-client.js";
import { cn } from "#src/lib/cn.js";
import { errorMessage, t } from "#src/messages/pt-br.js";

const text = t.proposal;
const MARK_OF = { add: "added", update: "changed", remove: "removed" };
const NO_MARKS = new Map();
const FIT = { maxZoom: 1, padding: "12%", duration: 250 };

/** Aplica a escolha em memória. `null` quando a combinação não vale. */
function preview(before, operations, chosen) {
  try {
    const { diagram } = planProposal(before, operations, chosen);
    return compare(before, diagram);
  } catch (error) {
    if (error instanceof DomainError) return null;
    throw error;
  }
}

/**
 * Prévia de uma proposta no próprio desenho. Nada é gravado até aceitar.
 * @param {object} props
 * @param {string} props.projectId
 * @param {{ id: string, name: string, summary: string, diagramId: string | null, operations: import("#src/domain/diagrams/schema.js").Operation[] }} props.suggestion
 * @param {import("#src/domain/diagrams/schema.js").Diagram} props.before
 * @param {number} [props.revision]
 * @param {boolean} props.reviewer pode decidir
 * @param {(result: any) => void} props.onAccepted
 * @param {() => void} props.onLeave
 * @param {() => void} [props.onConflict]
 */
export function Review(props) {
  return (
    <ReactFlowProvider>
      <ReviewBody {...props} />
    </ReactFlowProvider>
  );
}

function ReviewBody({ projectId, suggestion, before, revision, reviewer, onAccepted, onLeave, onConflict }) {
  const { operations } = suggestion;
  const isNew = suggestion.diagramId === null;
  const toast = useToast();
  const flow = useReactFlow();
  const items = useMemo(() => itemsOf(operations), [operations]);
  const details = useMemo(() => describeItems(before, items), [before, items]);
  const [chosen, setChosen] = useState(() => new Set(items.map(({ key }) => key)));
  const [busy, setBusy] = useState(/** @type {"accept" | "reject" | null} */ (null));

  const kept = useMemo(() => new Set(acceptedItems(operations, chosen).map(({ key }) => key)), [operations, chosen]);
  const result = useMemo(() => preview(before, operations, chosen), [before, operations, chosen]);
  const complete = kept.size === items.length;
  const shown = result?.diagram ?? before;
  // Em um diagrama novo tudo é novo: marcar cada item só atrapalharia a leitura.
  const marks = isNew || !result ? NO_MARKS : result.marks;

  const [store] = useState(() => createEditorStore({ diagram: shown, onOperations: () => {}, onProblem: () => {} }));
  useEffect(() => store.setState({ diagram: shown }), [store, shown]);
  const context = useMemo(
    () => ({ store, editable: false, diagrams: [], diagramHref: () => "", marks }),
    [store, marks],
  );

  function show(item) {
    store.select(item.target === "node" ? { nodes: [item.id] } : { edges: [item.id] });
    const { rects, routes } = sceneOf(shown);
    const rect = rects.get(item.id);
    const point = rect ? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } : routes.get(item.id)?.label;
    if (point) void flow.setCenter(point.x, point.y, { zoom: Math.max(flow.getZoom(), 0.8), duration: 250 });
  }
  function toggle(key) {
    const next = new Set(chosen);
    if (!next.delete(key)) next.add(key);
    setChosen(next);
  }

  async function decide(decision) {
    setBusy(decision);
    try {
      const body = decision === "reject" ? { decision } : { decision, revision, ...(!complete && { items: [...kept] }) };
      const answer = await api(`/api/projects/${projectId}/suggestions/${suggestion.id}`, { method: "POST", body });
      toast(decision === "reject" ? text.rejected : isNew ? text.created : text.accepted);
      if (decision === "reject") onLeave();
      else onAccepted(answer);
    } catch (failure) {
      toast(errorMessage(failure.code), "error");
      setBusy(null);
      if (failure.code === "DIAGRAM_CONFLICT") onConflict?.();
      if (failure.code === "SUGGESTION_DECIDED") onLeave();
    }
  }

  const problem = result ? null : complete ? text.outdated : text.invalid;
  return (
    <EditorContext value={context}>
      <div data-review className="flex min-h-0 flex-1 max-md:flex-col">
        <div className="relative min-h-0 min-w-0 flex-1">
          <Canvas onProblem={() => {}} />
          <div role="toolbar" aria-label="Zoom" className="absolute bottom-3 left-3 z-10 flex gap-0.5 rounded-panel border border-line bg-panel p-0.5 shadow-float">
            <IconButton label={t.diagram.editor.zoomOut} icon={ZoomOut} side="top" onClick={() => flow.zoomOut({ duration: 150 })} />
            <IconButton label={t.diagram.editor.zoomIn} icon={ZoomIn} side="top" onClick={() => flow.zoomIn({ duration: 150 })} />
            <IconButton label={t.diagram.editor.fit} icon={Scan} side="top" onClick={() => flow.fitView(FIT)} />
          </div>
        </div>
        <aside aria-label={text.fromAi} className="flex w-96 shrink-0 flex-col border-l border-line bg-panel max-md:h-[55%] max-md:w-auto max-md:border-t max-md:border-l-0">
          <div className="border-b border-line p-4">
            <h1 className="text-heading break-words">{isNew ? suggestion.name : text.reviewOf(suggestion.name)}</h1>
            <p className="mt-1.5 break-words whitespace-pre-line text-ink-soft">{suggestion.summary}</p>
          </div>
          <ItemList {...{ items, details, kept, reviewer, toggle, show }} />
          <div className="grid gap-3 border-t border-line p-4">
            {problem && <Notice tone="error">{problem}</Notice>}
            {reviewer ? (
              <div className="flex flex-wrap gap-2">
                <Button className="flex-1" loading={busy === "accept"} disabled={busy !== null || !result || kept.size === 0} onClick={() => decide("accept")}>
                  {complete ? text.accept : text.acceptSome(kept.size, items.length)}
                </Button>
                <Button variant="secondary" loading={busy === "reject"} disabled={busy !== null} onClick={() => decide("reject")}>{text.reject}</Button>
              </div>
            ) : (
              <p className="text-ink-soft">{text.readOnly}</p>
            )}
            <Button variant="ghost" disabled={busy !== null} onClick={onLeave}>{text.leave}</Button>
          </div>
        </aside>
      </div>
    </EditorContext>
  );
}

function ItemList({ items, details, kept, reviewer, toggle, show }) {
  const selection = useEditorState((state) => state.selection);
  const selected = new Set([...selection.nodes, ...selection.edges]);
  return (
    <section aria-label={text.items} className="min-h-0 flex-1 overflow-y-auto p-2">
      {["remove", "update", "add"].map((change) => {
        const group = items.filter((item) => item.change === change);
        if (group.length === 0) return null;
        const { icon: Icon, text: tone } = MARKS[MARK_OF[change]];
        return (
          <div key={change} className="pb-3">
            <h2 className={cn("flex items-center gap-2 px-2 py-1.5 font-semibold", tone)}>
              <Icon aria-hidden className="size-4" strokeWidth={2.5} />
              {text.changesLabel[change]} ({group.length})
            </h2>
            <ul>
              {group.map((item) => {
                const { name, kind, details: lines } = details.get(item.key);
                const missing = item.requires.find((key) => !kept.has(key));
                const label = `${text.changesLabel[change]} ${kind.toLowerCase()}: ${name}`;
                return (
                  <li key={item.key} className={cn("flex items-start gap-2.5 rounded-control px-2 py-1.5 hover:bg-raised", selected.has(item.id) && "bg-raised shadow-[inset_3px_0_0_var(--accent)]")}>
                    <input
                      type="checkbox"
                      aria-label={label}
                      className="mt-0.5 size-4.5 shrink-0 accent-[var(--accent)]"
                      checked={kept.has(item.key)}
                      disabled={!reviewer || missing !== undefined}
                      onChange={() => toggle(item.key)}
                    />
                    <button type="button" title={text.show(name)} className="min-w-0 flex-1 text-left" onClick={() => show(item)}>
                      <span className="block font-medium break-words">{name}</span>
                      <span className="block text-sm break-words text-ink-soft">
                        {missing ? text.needs(details.get(missing).name) : [kind, ...lines].join(". ")}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

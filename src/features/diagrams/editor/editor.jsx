"use client";

import { ReactFlowProvider, useReactFlow } from "@xyflow/react";
import { Download, Ellipsis, Expand, History, Keyboard, Minimize2, Play, Redo2, Scan, Undo2, Workflow, ZoomIn, ZoomOut } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "./canvas.jsx";
import { addBranch, addNode, connect, extract, group, insert, removeSelection, ungroup } from "./commands.js";
import { EditorContext, useEditorState } from "./context.js";
import { Inspector } from "./inspector.jsx";
import { Palette } from "./palette.jsx";
import { createSaver, pendingSave } from "./saver.js";
import { createEditorStore } from "./store.js";
import { useShortcuts } from "./use-shortcuts.js";
import { VersionsDialog } from "./versions-dialog.jsx";
import { Button } from "#src/components/ui/button.jsx";
import { Dialog } from "#src/components/ui/dialog.jsx";
import { IconButton } from "#src/components/ui/icon-button.jsx";
import { Menu, MenuItem } from "#src/components/ui/menu.jsx";
import { useToast } from "#src/components/ui/toast.jsx";
import { TYPES } from "#src/domain/diagrams/types.js";
import { SuggestionReview } from "#src/features/diagrams/review/suggestion-review.jsx";
import { RulesDialog } from "#src/features/simulation/components/rules-dialog.jsx";
import { SimulationView } from "#src/features/simulation/components/simulation-view.jsx";
import { downloadDiagram } from "#src/features/diagrams/export.js";
import { organize } from "#src/features/diagrams/layout.js";
import { api } from "#src/lib/api-client.js";
import { cn } from "#src/lib/cn.js";
import { focusStore } from "#src/lib/focus.js";
import { errorMessage, t } from "#src/messages/pt-br.js";

const text = t.diagram.editor;
const FIT = { maxZoom: 1, padding: "10%", duration: 250 };
/** Última cópia, para colar também em outro diagrama do mesmo tipo. @type {ReturnType<typeof extract> | null} */
let clipboard = null;

/** Carrega o conteúdo e monta o editor. Recarregar troca a chave e começa de novo. */
export function DiagramEditor({ project, diagram, diagrams, editable }) {
  const url = `/api/projects/${project.id}/diagrams/${diagram.id}`;
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(/** @type {{ content: any, revision: number, attempt: number } | null} */ (null));
  const [error, setError] = useState(/** @type {string | null} */ (null));

  useEffect(() => {
    let active = true;
    pendingSave(url)
      .then(() => api(url))
      .then(({ diagram: { content, revision } }) => active && setLoaded({ content, revision, attempt }))
      .catch((failure) => active && setError(failure.code ?? "UNEXPECTED"));
    return () => {
      active = false;
    };
  }, [url, attempt]);

  const reload = useCallback(() => {
    setError(null);
    setLoaded(null);
    setAttempt((current) => current + 1);
  }, []);

  return (
    <div data-full-bleed className="flex h-full flex-col">
      {loaded ? (
        <ReactFlowProvider key={loaded.attempt}>
          <Workbench {...{ project, diagram, diagrams, editable, url, loaded, reload }} />
        </ReactFlowProvider>
      ) : (
        <div className="grid flex-1 place-items-center p-8">
          <h1 className="sr-only">{diagram.name}</h1>
          {error ? (
            <div role="alert" className="grid justify-items-center gap-3 text-center">
              <p className="font-semibold">{text.loadFailed}</p>
              <p className="text-ink-soft">{errorMessage(error)}</p>
              <Button onClick={reload}>{t.common.retry}</Button>
            </div>
          ) : (
            <p role="status" className="text-ink-soft">{text.loading}…</p>
          )}
        </div>
      )}
    </div>
  );
}

function Workbench({ project, diagram: { id, name }, diagrams, editable, url, loaded, reload }) {
  const toast = useToast();
  const flow = useReactFlow();
  const canvasRef = useRef(/** @type {HTMLDivElement | null} */ (null));
  const [status, setStatus] = useState(/** @type {{ value: string, code?: string }} */ ({ value: "saved" }));
  const [panel, setPanel] = useState(/** @type {"versions" | "shortcuts" | null} */ (null));
  const [canvasOnly, setCanvasOnly] = useState(false);
  const [exporting, setExporting] = useState(false);
  const router = useRouter();
  const search = useSearchParams();
  const suggestionId = search.get("proposta");
  const simulated = TYPES[loaded.content.type].simulated;
  const executionId = simulated ? search.get("simulacao") : null;
  /** Etapa com as regras abertas. */
  const [rulesOf, setRulesOf] = useState(/** @type {string | null} */ (null));

  const onProblem = useCallback(
    (problem) => toast(t.diagram.problems[problem] ?? t.errors.DIAGRAM_INVALID, "error"),
    [toast],
  );
  const [{ saver, store }] = useState(() => {
    const saver = createSaver({ url, revision: loaded.revision, onStatus: (value, code) => setStatus({ value, code }) });
    const base = createEditorStore({ diagram: loaded.content, onOperations: saver.push, onProblem });
    const link = (source, target) => {
      const { operation, id: edgeId } = connect(base.getState().diagram, source, target);
      return base.commit([operation], TYPES[loaded.content.type].ordered ? { select: { edges: [edgeId] } } : {});
    };
    return { saver, store: { ...base, connect: link } };
  });

  useEffect(() => {
    const onBeforeUnload = (event) => saver.dirty() && event.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("pagehide", saver.close);
    window.addEventListener("online", saver.retry);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("pagehide", saver.close);
      window.removeEventListener("online", saver.retry);
      saver.leave();
    };
  }, [saver]);

  useEffect(() => {
    document.documentElement.toggleAttribute("data-canvas-only", canvasOnly);
    return () => document.documentElement.removeAttribute("data-canvas-only");
  }, [canvasOnly]);

  // O chat pergunta e propõe sobre o que está nesta tela.
  useEffect(() => {
    /** @param {import("./store.js").EditorState} state */
    const publish = ({ selection }) =>
      focusStore.setState({ diagram: { id, name, selection: [...selection.nodes, ...selection.edges], prepare: saver.flush } });
    publish(store.getState());
    const stop = store.subscribe((state, before) => state.selection !== before.selection && publish(state));
    return () => {
      stop();
      focusStore.setState({ diagram: null });
    };
  }, [store, saver, id, name]);

  const actions = useMemo(() => {
    const state = () => store.getState();
    /** Confirma um comando que criou nós e os deixa selecionados. */
    const create = ({ operations, nodes }, edit = false) =>
      store.commit(operations, { select: { nodes }, edit: edit ? nodes[0] : undefined });
    return {
      add(kind) {
        const box = canvasRef.current?.getBoundingClientRect();
        if (!box) return;
        const center = flow.screenToFlowPosition({ x: box.x + box.width / 2, y: box.y + box.height / 2 }, { snapToGrid: false });
        create(addNode(state().diagram, { kind, center, avoid: true }), true);
      },
      addBranch: (parent) => create(addBranch(state().diagram, parent), true),
      addSibling(nodeId) {
        const parent = state().diagram.edges.find((edge) => edge.target === nodeId)?.source;
        if (parent) create(addBranch(state().diagram, parent), true);
      },
      duplicate() {
        const { diagram, selection } = state();
        if (selection.nodes.length) create(insert(diagram, extract(diagram, selection.nodes)));
      },
      copy() {
        const { diagram, selection } = state();
        if (selection.nodes.length === 0) return false;
        clipboard = extract(diagram, selection.nodes);
      },
      paste() {
        const { diagram } = state();
        if (clipboard?.type !== diagram.type) return false;
        create(insert(diagram, clipboard));
      },
      group: () => create(group(state().diagram, state().selection.nodes)),
      ungroup: () => create(ungroup(state().diagram, state().selection.nodes)),
      remove() {
        const { diagram, selection } = state();
        store.commit(removeSelection(diagram, selection));
      },
      organize() {
        if (!store.commit(organize(state().diagram))) toast(text.organized);
        requestAnimationFrame(() => flow.fitView(FIT));
      },
      fit: () => flow.fitView(FIT),
      editRules: setRulesOf,
      selectAll: () => store.select({ nodes: state().diagram.nodes.map((node) => node.id), edges: [] }),
    };
  }, [store, flow, toast]);

  /** O único item selecionado, ou `undefined`. */
  const single = () => {
    const { nodes, edges } = store.getState().selection;
    return nodes.length + edges.length === 1 ? { node: nodes[0], edge: edges[0] } : undefined;
  };
  const onMindmap = (action) => () => {
    const node = single()?.node;
    if (!node || !TYPES[store.getState().diagram.type].tree) return false;
    action(node);
  };
  // Com a revisão ou a simulação na tela, o editor está escondido.
  useShortcuts(suggestionId || executionId ? {} : {
    "mod+a": actions.selectAll,
    "mod+c": actions.copy,
    "shift+1": actions.fit,
    f: () => setCanvasOnly((current) => !current),
    "shift+?": () => setPanel("shortcuts"),
    "?": () => setPanel("shortcuts"),
    escape() {
      const { nodes, edges } = store.getState().selection;
      if (nodes.length + edges.length) store.select({});
      else setCanvasOnly(false);
    },
    ...(editable && {
      "mod+z": store.undo,
      "mod+shift+z": store.redo,
      "mod+y": store.redo,
      "mod+v": actions.paste,
      "mod+d": actions.duplicate,
      "mod+g": actions.group,
      "mod+shift+g": actions.ungroup,
      "shift+o": actions.organize,
      delete: actions.remove,
      backspace: actions.remove,
      f2: () => store.edit(single()?.node ?? single()?.edge ?? null),
      tab: onMindmap(actions.addBranch),
      enter: onMindmap(actions.addSibling),
      ...Object.fromEntries(Object.keys(TYPES[loaded.content.type].kinds).map((kind, i) => [String(i + 1), () => actions.add(kind)])),
    }),
  });

  async function onExport(format) {
    const { diagram } = store.getState();
    if (diagram.nodes.length === 0) return toast(text.exportEmpty, "error");
    setExporting(true);
    try {
      await downloadDiagram(diagram, name, format);
    } catch {
      toast(text.exportFailed, "error");
    } finally {
      setExporting(false);
    }
  }

  const context = useMemo(
    () => ({ store, editable, diagrams: diagrams.filter((other) => other.id !== id), diagramHref: (other) => `/projetos/${project.id}/diagramas/${other}` }),
    [store, editable, diagrams, id, project.id],
  );
  const failed = status.value === "conflict" || status.value === "failed";
  const here = `/projetos/${project.id}/diagramas/${id}`;
  const closeReview = () => router.replace(here);

  if (suggestionId && !failed) {
    return (
      <SuggestionReview
        key={suggestionId}
        projectId={project.id}
        suggestionId={suggestionId}
        diagramId={id}
        reviewer={editable}
        prepare={async () => {
          await saver.flush();
          return { diagram: store.getState().diagram, revision: saver.revision() };
        }}
        onAccepted={({ operations, revision }) => {
          saver.advance(revision);
          store.commit(operations, { saved: true, select: {} });
          closeReview();
        }}
        onLeave={closeReview}
        onConflict={reload}
      />
    );
  }

  const saveRules = (operations) => {
    if (store.commit(operations)) toast(t.simulation.rules.saved);
    setRulesOf(null);
  };
  if (executionId && !failed) {
    return (
      <SimulationView
        url={url}
        name={name}
        executionId={executionId}
        editable={editable}
        prepare={async () => {
          await saver.flush();
          return store.getState().diagram;
        }}
        // Só o endereço muda: o editor continua montado por baixo.
        onShow={(shown) => window.history.replaceState(null, "", `${here}?simulacao=${shown}`)}
        onLeave={(nodeId) => {
          window.history.replaceState(null, "", here);
          if (!nodeId) return;
          store.select({ nodes: [nodeId] });
          setRulesOf(nodeId);
        }}
      />
    );
  }

  return (
    <EditorContext value={context}>
      <div className="hide-in-focus flex min-h-12 shrink-0 items-center gap-1 border-b border-line bg-panel px-3">
        <nav aria-label={t.diagram.title} className="mr-2 flex min-w-0 items-baseline gap-2">
          <Link href={`/projetos/${project.id}`} className="max-w-48 truncate text-ink-soft hover:text-ink max-sm:hidden">{project.name}</Link>
          <span aria-hidden className="text-ink-soft max-sm:hidden">/</span>
          <h1 className="min-w-0 truncate text-base">{name}</h1>
        </nav>
        <p role="status" className={cn("mr-auto shrink-0 text-sm", failed || status.value === "offline" ? "text-removed" : "text-ink-soft")}>
          {editable ? text.status[status.value] : text.viewOnly}
        </p>
        {simulated && (
          <Button variant="secondary" className="mr-1 h-9 px-3" onClick={() => window.history.pushState(null, "", `${here}?simulacao=nova`)}>
            <Play aria-hidden className="size-4" />{t.simulation.open}
          </Button>
        )}
        {editable && <HistoryButtons store={store} />}
        {editable && !TYPES[loaded.content.type].ordered && <IconButton label={text.organize} shortcut="Shift O" icon={Workflow} onClick={actions.organize} className="max-sm:hidden" />}
        <IconButton label={text.versions} icon={History} onClick={() => setPanel("versions")} className="max-sm:hidden" />
        <Menu
          align="end"
          trigger={<Button variant="ghost" className="max-sm:hidden" loading={exporting}><Download aria-hidden className="size-4.5" />{text.export}</Button>}
        >
          <MenuItem onSelect={() => onExport("png")}>{text.exportPng}</MenuItem>
          <MenuItem onSelect={() => onExport("svg")}>{text.exportSvg}</MenuItem>
        </Menu>
        <IconButton label={text.shortcuts} shortcut="?" icon={Keyboard} onClick={() => setPanel("shortcuts")} className="max-sm:hidden" />
        <Menu
          align="end"
          trigger={<Button variant="ghost" size="icon" className="sm:hidden" aria-label={text.more}><Ellipsis aria-hidden className="size-5" /></Button>}
        >
          {editable && !TYPES[loaded.content.type].ordered && <MenuItem icon={Workflow} onSelect={actions.organize}>{text.organize}</MenuItem>}
          <MenuItem icon={History} onSelect={() => setPanel("versions")}>{text.versions}</MenuItem>
          <MenuItem icon={Download} onSelect={() => onExport("png")}>{text.exportPng}</MenuItem>
          <MenuItem icon={Download} onSelect={() => onExport("svg")}>{text.exportSvg}</MenuItem>
        </Menu>
      </div>
      <div className="relative flex min-h-0 flex-1">
        <div ref={canvasRef} className="relative min-w-0 flex-1">
          <Canvas onProblem={onProblem} />
          {editable && <Palette onAdd={actions.add} />}
          <EmptyHint editable={editable} />
          <div role="toolbar" aria-label="Zoom" className="absolute bottom-3 left-3 z-10 flex gap-0.5 rounded-panel border border-line bg-panel p-0.5 shadow-float">
            <IconButton label={text.zoomOut} icon={ZoomOut} side="top" onClick={() => flow.zoomOut({ duration: 150 })} />
            <IconButton label={text.zoomIn} icon={ZoomIn} side="top" onClick={() => flow.zoomIn({ duration: 150 })} />
            <IconButton label={text.fit} shortcut="Shift 1" icon={Scan} side="top" onClick={actions.fit} />
            <IconButton
              label={canvasOnly ? text.leaveFocus : text.focus}
              shortcut="F"
              icon={canvasOnly ? Minimize2 : Expand}
              side="top"
              aria-pressed={canvasOnly}
              onClick={() => setCanvasOnly(!canvasOnly)}
            />
          </div>
        </div>
        <Inspector actions={actions} />
      </div>
      <VersionsDialog
        open={panel === "versions"}
        onOpenChange={() => setPanel(null)}
        url={url}
        editable={editable}
        beforeUse={async () => {
          await saver.flush();
          return saver.revision();
        }}
        onRestored={reload}
      />
      <Dialog open={panel === "shortcuts"} onOpenChange={() => setPanel(null)} title={text.shortcuts}>
        <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2">
          {text.shortcutList.map(([label, keys]) => (
            <div key={label} className="contents"><dt>{label}</dt><dd className="text-right text-ink-soft">{keys}</dd></div>
          ))}
        </dl>
        <p className="mt-4 text-sm text-ink-soft">{text.macHint}</p>
      </Dialog>
      {rulesOf && <RulesDialog diagram={store.getState().diagram} nodeId={rulesOf} editable={editable} onSave={saveRules} onClose={() => setRulesOf(null)} />}
      <FailedSave open={failed} status={status} store={store} url={url} name={name} project={project} reload={reload} />
    </EditorContext>
  );
}

function HistoryButtons({ store }) {
  const canUndo = useEditorState((state) => state.past.length > 0);
  const canRedo = useEditorState((state) => state.future.length > 0);
  return (
    <>
      <IconButton label={text.undo} shortcut="Ctrl Z" icon={Undo2} disabled={!canUndo} onClick={store.undo} />
      <IconButton label={text.redo} shortcut="Ctrl Shift Z" icon={Redo2} disabled={!canRedo} onClick={store.redo} />
    </>
  );
}

function EmptyHint({ editable }) {
  const empty = useEditorState((state) => state.diagram.nodes.length === 0);
  if (!empty || !editable) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-[5] grid place-items-center p-20">
      <div className="max-w-xs bg-canvas p-3 text-center">
        <p className="font-semibold">{text.emptyCanvas}</p>
        <p className="mt-1 text-ink-soft">{text.emptyCanvasBody}</p>
      </div>
    </div>
  );
}

/** O salvamento parou de vez: a pessoa escolhe entre guardar uma cópia e recarregar. */
function FailedSave({ open, status, store, url, name, project, reload }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function keepCopy() {
    setBusy(true);
    try {
      const { diagram: content } = store.getState();
      const { diagram } = await api(url.slice(0, url.lastIndexOf("/")), {
        method: "POST",
        body: { name: t.diagram.copyOf(name), type: content.type, content },
      });
      toast(t.diagram.duplicated);
      router.push(`/projetos/${project.id}/diagramas/${diagram.id}`);
      router.refresh();
    } catch (failure) {
      toast(errorMessage(failure.code), "error");
      setBusy(false);
    }
  }
  const conflict = status.value === "conflict";
  return (
    <Dialog
      open={open}
      onOpenChange={() => {}}
      closable={false}
      title={conflict ? text.conflictTitle : text.failedTitle}
      description={conflict ? text.conflictBody : errorMessage(status.code)}
    >
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={reload}>{text.reload}</Button>
        <Button loading={busy} onClick={keepCopy}>{text.keepCopy}</Button>
      </div>
    </Dialog>
  );
}

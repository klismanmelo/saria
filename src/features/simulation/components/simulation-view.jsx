"use client";

import { ReactFlowProvider, useReactFlow } from "@xyflow/react";
import { ArrowLeft, Check, ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, CircleSlash, History, Play, RotateCcw, Scan, Trash2, X, ZoomIn, ZoomOut } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { conclusionOf, describeCondition, describeProblem, formatValue, localNumbers, namesOf, reasonOf } from "../explain.js";
import { TextCell, ValueCell } from "./written-value.jsx";
import { Button } from "#src/components/ui/button.jsx";
import { DateTime } from "#src/components/ui/date-time.jsx";
import { SelectField } from "#src/components/ui/field.jsx";
import { IconButton } from "#src/components/ui/icon-button.jsx";
import { Notice } from "#src/components/ui/notice.jsx";
import { useToast } from "#src/components/ui/toast.jsx";
import { emptyDiagram } from "#src/domain/diagrams/schema.js";
import { compare } from "#src/domain/diagrams/proposal.js";
import { readValue, writeValue } from "#src/domain/simulation/contract.js";
import { receivedAt } from "#src/domain/simulation/engine.js";
import { checkFlow, startInputs, stepsOf } from "#src/domain/simulation/flow.js";
import { Canvas } from "#src/features/diagrams/editor/canvas.jsx";
import { EditorContext } from "#src/features/diagrams/editor/context.js";
import { createEditorStore } from "#src/features/diagrams/editor/store.js";
import { sceneOf } from "#src/features/diagrams/svg.js";
import { api } from "#src/lib/api-client.js";
import { cn } from "#src/lib/cn.js";
import { errorMessage, t } from "#src/messages/pt-br.js";

const text = t.simulation;
const NEW = "nova";
const FIT = { maxZoom: 1, padding: "12%", duration: 250 };
const NO_MARKS = new Map();
const OUTCOMES = {
  COMPLETED: { icon: Check, tone: "ok", color: "text-created" },
  FAILED: { icon: X, tone: "error", color: "text-removed" },
  STOPPED: { icon: CircleSlash, tone: "error", color: "text-removed" },
};

/**
 * Simulação sobre o próprio desenho. Não altera o diagrama: `onLeave(nodeId)`
 * volta ao editor, com as regras daquela etapa abertas quando há o que corrigir.
 */
export function SimulationView(props) {
  return (
    <ReactFlowProvider>
      <Simulation {...props} />
    </ReactFlowProvider>
  );
}

/** O que foi percorrido até um passo. */
function marksUntil(steps, index) {
  const marks = new Map();
  for (const [i, { nodeId, failure, next }] of steps.slice(0, index + 1).entries()) {
    marks.set(nodeId, failure || marks.get(nodeId) === "failed" ? "failed" : "visited");
    if (next && i < index) marks.set(next.edgeId, "visited");
  }
  return marks;
}

function Simulation({ url, name, executionId, editable, prepare, onShow, onLeave }) {
  const toast = useToast();
  const flow = useReactFlow();
  const frame = useRef(/** @type {HTMLDivElement | null} */ (null));
  const [current, setCurrent] = useState(/** @type {import("#src/domain/diagrams/schema.js").Diagram | null} */ (null));
  const [execution, setExecution] = useState(/** @type {any} */ (null));
  const [index, setIndex] = useState(0);
  const [form, setForm] = useState({ values: /** @type {Record<string, string>} */ ({}), failures: /** @type {string[]} */ ([]), scenario: "" });
  const [lists, setLists] = useState(/** @type {{ executions: any[], scenarios: any[] }} */ ({ executions: [], scenarios: [] }));
  const [showHistory, setShowHistory] = useState(false);
  const [busy, setBusy] = useState(false);
  const latest = useRef({ prepare, onShow });
  useEffect(() => {
    latest.current = { prepare, onShow };
  });

  const loadLists = useCallback(async () => {
    try {
      setLists(await api(`${url}/simulations`));
    } catch (failure) {
      toast(errorMessage(failure.code), "error");
    }
  }, [url, toast]);
  useEffect(() => {
    let active = true;
    latest.current.prepare().then((diagram) => active && setCurrent(diagram));
    void loadLists();
    return () => {
      active = false;
    };
  }, [loadLists]);

  /** Mostra um resultado e deixa o formulário pronto para repetir. */
  const show = useCallback((next) => {
    setExecution(next);
    setIndex(next.result.steps.length - 1);
    setForm({
      values: Object.fromEntries(Object.entries(next.result.inputs).map(([key, value]) => [key, writeValue(value, localNumbers).value])),
      failures: next.failures,
      scenario: next.scenario ?? "",
    });
  }, []);

  const wanted = executionId === NEW ? null : executionId;
  const shownId = execution?.id ?? null;
  /** Resultado que acabou de chegar, para não buscar de novo. */
  const fresh = useRef(/** @type {any} */ (null));
  useEffect(() => {
    if (wanted === shownId) return;
    if (wanted === null) return setExecution(null);
    if (fresh.current?.id === wanted) return show(fresh.current);
    let active = true;
    api(`${url}/simulations/${wanted}`)
      .then(({ execution: found }) => active && show(found))
      .catch((failure) => {
        if (!active) return;
        toast(errorMessage(failure.code), "error");
        latest.current.onShow(NEW);
      });
    return () => {
      active = false;
    };
  }, [wanted, shownId, url, show, toast]);

  const diagram = execution?.flow ?? current;
  const steps = execution?.result.steps;
  const marks = useMemo(() => (steps ? marksUntil(steps, index) : NO_MARKS), [steps, index]);
  const outdated = useMemo(
    () => Boolean(execution && current && compare(execution.flow, current).marks.size),
    [execution, current],
  );

  const [store] = useState(() => createEditorStore({ diagram: emptyDiagram("flowchart"), onOperations: () => {}, onProblem: () => {} }));
  useEffect(() => {
    if (!diagram) return;
    store.setState({ diagram, selection: { nodes: [], edges: [] } });
    const frameId = requestAnimationFrame(() => flow.fitView({ ...FIT, duration: 0 }));
    return () => cancelAnimationFrame(frameId);
  }, [store, diagram, flow]);

  // O passo atual fica selecionado no desenho, e clicar em uma etapa leva ao passo dela.
  const nodeId = steps?.[index]?.nodeId;
  useEffect(() => {
    if (!nodeId || !diagram) return;
    store.select({ nodes: [nodeId] });
    const rect = sceneOf(diagram).rects.get(nodeId);
    const area = frame.current?.getBoundingClientRect();
    if (!rect || !area) return;
    const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    const { x, y } = flow.flowToScreenPosition(center);
    const visible = x > area.left && x < area.right && y > area.top && y < area.bottom;
    if (!visible) void flow.setCenter(center.x, center.y, { zoom: flow.getZoom(), duration: 250 });
  }, [store, flow, diagram, nodeId]);
  useEffect(
    () =>
      store.subscribe(({ selection }, before) => {
        if (!steps || selection === before.selection || selection.nodes.length !== 1) return;
        const [chosen] = selection.nodes;
        setIndex((at) => {
          if (steps[at]?.nodeId === chosen) return at;
          const found = steps.findIndex((step) => step.nodeId === chosen);
          return found === -1 ? at : found;
        });
      }),
    [store, steps],
  );

  const context = useMemo(() => ({ store, editable: false, diagrams: [], diagramHref: () => "", marks }), [store, marks]);

  async function start(body) {
    setBusy(true);
    try {
      const { execution: done } = await api(`${url}/simulations`, { method: "POST", body });
      fresh.current = done;
      onShow(done.id);
      void loadLists();
    } catch (failure) {
      toast(errorMessage(failure.code), "error");
    } finally {
      setBusy(false);
    }
  }
  function open(id) {
    setShowHistory(false);
    onShow(id);
  }

  return (
    <EditorContext value={context}>
      <div className="flex min-h-0 flex-1 max-md:flex-col">
        <div ref={frame} className="relative min-h-0 min-w-0 flex-1">
          {diagram ? <Canvas onProblem={() => {}} /> : <p role="status" className="grid h-full place-items-center text-ink-soft">{t.workspace.loading}</p>}
          <div role="toolbar" aria-label="Zoom" className="absolute bottom-3 left-3 z-10 flex gap-0.5 rounded-panel border border-line bg-panel p-0.5 shadow-float">
            <IconButton label={t.diagram.editor.zoomOut} icon={ZoomOut} side="top" onClick={() => flow.zoomOut({ duration: 150 })} />
            <IconButton label={t.diagram.editor.zoomIn} icon={ZoomIn} side="top" onClick={() => flow.zoomIn({ duration: 150 })} />
            <IconButton label={t.diagram.editor.fit} icon={Scan} side="top" onClick={() => flow.fitView(FIT)} />
          </div>
        </div>
        <aside aria-label={text.title} className="flex w-96 shrink-0 flex-col border-l border-line bg-panel max-md:h-[60%] max-md:w-auto max-md:border-t max-md:border-l-0">
          <div className="flex items-start gap-1 border-b border-line py-2 pr-2 pl-2">
            <IconButton label={text.leave} icon={ArrowLeft} side="bottom" onClick={() => onLeave()} />
            <h1 className="min-w-0 flex-1 self-center text-heading break-words">{text.simulating(name)}</h1>
            <IconButton label={text.history} icon={History} side="left" aria-pressed={showHistory} onClick={() => setShowHistory(!showHistory)} />
          </div>
          {showHistory ? (
            <HistoryList executions={lists.executions} selected={execution?.id} onOpen={open} />
          ) : execution ? (
            <Result {...{ execution, index, setIndex, outdated }} onRestart={() => onShow(NEW)} />
          ) : (
            current && (
              <Setup
                {...{ diagram: current, form, setForm, busy, editable, url }}
                scenarios={lists.scenarios}
                reload={loadLists}
                onStart={start}
                onFix={onLeave}
              />
            )
          )}
        </aside>
      </div>
    </EditorContext>
  );
}

/** Dados de entrada, falhas de propósito e o que falta no fluxo. */
function Setup({ diagram, form, setForm, busy, editable, url, scenarios, reload, onStart, onFix }) {
  const toast = useToast();
  const [errors, setErrors] = useState(/** @type {Record<string, string>} */ ({}));
  const [saving, setSaving] = useState(/** @type {string | null} */ (null));
  const nameOf = useMemo(() => namesOf(diagram), [diagram]);
  const problems = useMemo(() => checkFlow(diagram), [diagram]);
  const blocking = problems.filter((problem) => problem.blocking);
  const warnings = problems.filter((problem) => !problem.blocking);
  const inputs = startInputs(diagram);
  const start = diagram.nodes.find(({ kind }) => kind === "flow.start");
  const steps = stepsOf(diagram);
  const failures = form.failures.filter((id) => steps.some((step) => step.id === id));
  const scenario = scenarios.find((item) => item.name === form.scenario);

  /** Valores digitados. Campo vazio vai como vazio: testar a falta de um dado também vale. */
  function read() {
    /** @type {Record<string, any>} */
    const values = {};
    /** @type {Record<string, string>} */
    const found = {};
    for (const { name, type } of inputs) {
      const written = form.values[name] ?? "";
      if (!written.trim()) continue;
      const result = readValue(type, written, localNumbers);
      if ("value" in result) values[name] = result.value;
      else found[name] = text.rules.issues[result.code];
    }
    setErrors(found);
    return Object.keys(found).length ? null : { inputs: values, failures };
  }
  function submit(event) {
    event.preventDefault();
    const body = read();
    if (body) onStart({ ...body, scenario: scenario?.name ?? null });
  }
  function choose(name) {
    const chosen = scenarios.find((item) => item.name === name);
    setErrors({});
    setForm({
      scenario: name,
      failures: chosen?.failures ?? [],
      values: Object.fromEntries(Object.entries(chosen?.inputs ?? {}).map(([key, value]) => [key, writeValue(value, localNumbers).value])),
    });
  }
  const change = (patch) => setForm((current) => ({ ...current, scenario: "", ...patch }));

  async function save() {
    const body = read();
    if (!body) return;
    try {
      const { scenario: saved } = await api(`${url}/scenarios`, { method: "POST", body: { ...body, name: saving } });
      await reload();
      setForm((current) => ({ ...current, scenario: saved.name }));
      setSaving(null);
      toast(text.scenarioSaved);
    } catch (failure) {
      toast(errorMessage(failure.fields?.[0]?.code ?? failure.code), "error");
    }
  }
  async function remove() {
    try {
      await api(`${url}/scenarios/${scenario.id}`, { method: "DELETE" });
      await reload();
      change({});
      toast(text.scenarioDeleted);
    } catch (failure) {
      toast(errorMessage(failure.code), "error");
    }
  }

  return (
    <>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-5 overflow-y-auto p-4">
        {blocking.length > 0 && <Problems title={text.blocked} tone="error" {...{ problems: blocking, nameOf, editable, onFix }} />}
        {warnings.length > 0 && <Problems title={text.warnings} tone="info" {...{ problems: warnings, nameOf, editable, onFix }} />}

        {scenarios.length > 0 && (
          <div className="flex items-end gap-1">
            <SelectField className="flex-1" label={text.scenario} value={scenario?.name ?? ""} options={[["", text.noScenario], ...scenarios.map((item) => [item.name, item.name])]} onChange={(event) => choose(event.target.value)} />
            {editable && scenario && <IconButton label={text.deleteScenario} icon={Trash2} side="left" onClick={remove} />}
          </div>
        )}

        <form id="simulation" method="post" noValidate onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <h2 className="font-semibold">{text.inputs}</h2>
          {inputs.length === 0 && <p className="text-ink-soft">{text.noInputs}</p>}
          {inputs.map(({ name, type, required }) => (
            <ValueCell
              key={name}
              kind={type}
              label={required ? name : `${name} (${text.optional})`}
              value={form.values[name] ?? ""}
              error={errors[name]}
              onChange={(value) => change({ values: { ...form.values, [name]: value } })}
            />
          ))}
          {editable && start && <Button variant="ghost" className="justify-self-start px-2" onClick={() => onFix(start.id)}>{text.editInputs}</Button>}
        </form>

        <details className="group" open={failures.length > 0 || undefined}>
          <summary className="cursor-pointer font-semibold">
            {text.failures}{failures.length > 0 && <span className="font-normal text-ink-soft">: {text.chosenFailures(failures.length)}</span>}
          </summary>
          <p className="mt-1 text-sm text-ink-soft">{text.failuresHint}</p>
          <ul className="mt-2 grid gap-1">
            {steps.map(({ id }) => (
              <li key={id}>
                <label className="flex items-start gap-2.5 py-0.5">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4.5 shrink-0 accent-[var(--accent)]"
                    checked={failures.includes(id)}
                    onChange={(event) => change({ failures: event.target.checked ? [...failures, id] : failures.filter((other) => other !== id) })}
                  />
                  <span className="min-w-0 break-words">{nameOf(id)}</span>
                </label>
              </li>
            ))}
          </ul>
        </details>

        {editable && (saving === null ? (
          <Button variant="ghost" className="justify-self-start px-2" onClick={() => setSaving(form.scenario)}>{text.saveScenario}</Button>
        ) : (
          <form method="post" className="grid gap-2" onSubmit={(event) => { event.preventDefault(); void save(); }}>
            <TextCell label={text.scenarioName} hint={text.scenarioHint} maxLength={80} value={saving} onChange={setSaving} />
            <div className="flex gap-2">
              <Button type="submit" variant="secondary">{text.saveScenario}</Button>
              <Button variant="ghost" onClick={() => setSaving(null)}>{t.common.cancel}</Button>
            </div>
          </form>
        ))}
      </div>
      <div className="border-t border-line p-4">
        <Button type="submit" form="simulation" className="w-full" loading={busy} disabled={blocking.length > 0}><Play aria-hidden className="size-4" />{text.start}</Button>
      </div>
    </>
  );
}

const Problems = ({ title, tone, problems, nameOf, editable, onFix }) => (
  <Notice tone={tone}>
    <h2 className="font-semibold">{title}</h2>
    <ul className="mt-1 grid gap-2">
      {problems.map((problem) => (
        <li key={`${problem.code}${problem.nodeId}${problem.field}`}>
          {describeProblem(problem, nameOf)}
          {editable && problem.nodeId && (
            <button type="button" className="block font-medium text-accent-ink underline underline-offset-4" onClick={() => onFix(problem.nodeId)}>{text.fix(nameOf(problem.nodeId))}</button>
          )}
        </li>
      ))}
    </ul>
  </Notice>
);

function HistoryList({ executions, selected, onOpen }) {
  return (
    <section aria-label={text.history} className="min-h-0 flex-1 overflow-y-auto p-4">
      <h2 className="font-semibold">{text.history}</h2>
      <p className="mb-3 text-sm text-ink-soft">{executions.length ? text.historyHint : text.noHistory}</p>
      <ul className="grid gap-0.5">
        {executions.map(({ id, outcome, scenario, createdAt, author }) => {
          const { icon: Icon, color } = OUTCOMES[outcome];
          return (
            <li key={id}>
              <button
                type="button"
                aria-current={selected === id || undefined}
                onClick={() => onOpen(id)}
                className={cn("flex w-full items-start gap-2.5 rounded-control px-2 py-1.5 text-left hover:bg-raised", selected === id && "bg-raised shadow-[inset_3px_0_0_var(--accent)]")}
              >
                <Icon aria-hidden className={cn("mt-1 size-4 shrink-0", color)} strokeWidth={2.5} />
                <span className="min-w-0">
                  <span className="block font-medium break-words">{scenario ? `${scenario}: ${text.outcomes[outcome].toLowerCase()}` : text.outcomes[outcome]}</span>
                  <span className="block text-sm text-ink-soft"><DateTime value={createdAt} time />{author && `, ${author.name}`}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Resultado e passo a passo. O passo atual também aparece no desenho. */
function Result({ execution, index, setIndex, outdated, onRestart }) {
  const { flow, result, scenario } = execution;
  const { steps, outcome, output, ignored } = result;
  const nameOf = useMemo(() => namesOf(flow), [flow]);
  const list = useRef(/** @type {HTMLOListElement | null} */ (null));
  const { tone, icon: Icon, color } = OUTCOMES[outcome];
  useEffect(() => {
    list.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
  }, [index]);
  const last = steps.length - 1;
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid gap-3 p-4">
          <Notice tone={tone}>
            <h2 className={cn("flex items-center gap-2 font-semibold", color)}><Icon aria-hidden className="size-4" strokeWidth={2.5} />{text.outcomes[outcome]}</h2>
            <p className="break-words">{conclusionOf(result, nameOf)}</p>
          </Notice>
          {scenario && <p className="text-ink-soft">{text.scenario}: {scenario}</p>}
          {outdated && <p className="text-ink-soft">{text.outdated}</p>}
          {ignored.length > 0 && <p className="text-ink-soft">{text.ignored(ignored.join(", "))}</p>}
          <Values title={text.output} values={Object.entries(output)} />
        </div>
        <h2 className="px-4 font-semibold">{text.steps}</h2>
        <ol ref={list} className="p-2">
          {steps.map((step, i) => (
            <li key={i}>
              <button
                type="button"
                aria-current={i === index ? "step" : undefined}
                onClick={() => setIndex(i)}
                className={cn("flex w-full items-start gap-2.5 rounded-control px-2 py-1.5 text-left hover:bg-raised", i === index && "bg-raised shadow-[inset_3px_0_0_var(--accent)]", i > index && "text-ink-soft")}
              >
                <span className="min-w-5 shrink-0 text-right tabular-nums">{i + 1}</span>
                <span className="min-w-0 flex-1 font-medium break-words">{nameOf(step.nodeId)}</span>
                {step.failure && <span className="flex items-center gap-1 text-sm font-semibold text-removed"><X aria-hidden className="size-4" strokeWidth={2.5} />{t.diagram.marks.failed}</span>}
              </button>
              {i === index && <StepDetails {...{ step, nameOf, received: receivedAt(result, i), targetOf: (edgeId) => nameOf(flow.edges.find(({ id }) => id === edgeId)?.target) }} />}
            </li>
          ))}
        </ol>
      </div>
      <div className="grid gap-2 border-t border-line p-4">
        <div role="toolbar" aria-label={text.steps} className="flex items-center justify-between">
          <IconButton label={text.first} icon={ChevronFirst} side="top" disabled={index === 0} onClick={() => setIndex(0)} />
          <IconButton label={text.previous} icon={ChevronLeft} side="top" disabled={index === 0} onClick={() => setIndex(index - 1)} />
          <p role="status" className="tabular-nums">{text.step(index + 1, steps.length)}</p>
          <IconButton label={text.next} icon={ChevronRight} side="top" disabled={index === last} onClick={() => setIndex(index + 1)} />
          <IconButton label={text.last} icon={ChevronLast} side="top" disabled={index === last} onClick={() => setIndex(last)} />
        </div>
        <Button onClick={onRestart}><RotateCcw aria-hidden className="size-4" />{text.restart}</Button>
      </div>
    </>
  );
}

function StepDetails({ step, nameOf, received, targetOf }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 pt-1 pr-2 pb-4 pl-9.5">
      <p className="break-words">{reasonOf(step, nameOf)}</p>
      <Values title={text.received} values={[...received]} empty={text.receivedNothing} />
      {step.validations.length > 0 && (
        <Checks title={text.checks} groups={step.validations.map(({ message, result }) => ({ note: result.passed ? null : message, result }))} />
      )}
      {step.options.length > 0 && (
        <Checks title={text.options} groups={step.options.map(({ edgeId, result }) => ({ title: text.pathTo(targetOf(edgeId)), result }))} />
      )}
      <Values title={text.produced} values={step.produced.map(({ name, value }) => [name, value])} empty={text.producedNothing} removed />
    </div>
  );
}

const Values = ({ title, values, empty, removed = false }) =>
  values.length === 0 && !empty ? null : (
    <section>
      <h3 className="text-sm font-medium">{title}</h3>
      {values.length === 0 ? <p className="text-sm text-ink-soft">{empty}</p> : (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 text-sm">
          {[...values].sort(([a], [b]) => a.localeCompare(b, "pt-BR")).map(([name, value]) => (
            <div key={name} className="contents">
              <dt className="max-w-40 break-words text-ink-soft">{name}</dt>
              <dd className="break-words">{removed && value === null ? text.removed : formatValue(value)}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );

const Checks = ({ title, groups }) => (
  <section>
    <h3 className="text-sm font-medium">{title}</h3>
    <ul className="grid gap-1.5 text-sm">
      {groups.map((group, i) => (
        <li key={i}>
          {group.title && <p>{group.title}</p>}
          <ul>
            {group.result.conditions.map((condition, j) => {
              const { passed } = condition;
              const Icon = passed ? Check : passed === false ? X : CircleSlash;
              return (
                <li key={j} className="flex items-start gap-1.5">
                  <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", passed ? "text-created" : passed === false ? "text-removed" : "text-ink-soft")} strokeWidth={2.5} />
                  <span className="min-w-0 break-words">
                    {describeCondition(condition)}: {passed === null ? text.skipped : (passed ? text.yes : text.no).toLowerCase()}
                  </span>
                </li>
              );
            })}
          </ul>
          {group.note && <p className="pl-5.5 text-removed">{group.note}</p>}
        </li>
      ))}
    </ul>
  </section>
);

"use client";

import { useState } from "react";
import { Drawing } from "./drawing.jsx";
import { PURCHASE } from "../examples.js";
import { runFlow } from "#src/domain/simulation/engine.js";
import { conclusionOf, namesOf, reasonOf } from "#src/features/simulation/explain.js";
import { cn } from "#src/lib/cn.js";
import { t } from "#src/messages/pt-br.js";

const text = t.landing.demo;
const nameOf = namesOf(PURCHASE.wide);
const money = (value) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

/** O motor de verdade, no navegador de quem visita: mudar um valor refaz a simulação. */
export function FlowDemo() {
  const [value, setValue] = useState(300);
  const [refused, setRefused] = useState(true);
  const result = runFlow(PURCHASE.wide, { inputs: { "pedido.valor": value }, failures: refused ? ["cobrar"] : [] });
  const { steps } = result;

  const marks = new Map();
  for (const [step, { nodeId, failure, next }] of steps.entries()) {
    marks.set(nodeId, { step, failed: Boolean(failure) });
    if (next) marks.set(next.edgeId, { step });
  }
  // O traçado só recomeça quando o caminho muda, e não a cada valor.
  const path = steps.map(({ nodeId, failure }) => nodeId + (failure ? "!" : "")).join();

  return (
    <section aria-label={text.label} className="grid overflow-hidden rounded-panel border border-line lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr]">
      <form className="grid content-start gap-5 bg-panel p-5 max-lg:border-b lg:col-start-2 lg:border-l border-line" onSubmit={(event) => event.preventDefault()}>
        <label className="grid gap-2">
          <span className="flex items-baseline justify-between gap-3 font-medium">
            {text.value}
            <span className="text-heading font-semibold tabular-nums">{money(value)}</span>
          </span>
          <input type="range" min={10} max={2000} step={10} value={value} aria-valuetext={money(value)} onChange={(event) => setValue(Number(event.target.value))} className="h-6 w-full cursor-pointer accent-[var(--accent-ink)]" />
          <span className="text-sm text-ink-soft">{text.hint}</span>
        </label>
        <label className="flex items-center gap-2.5 font-medium">
          <input type="checkbox" checked={refused} onChange={(event) => setRefused(event.target.checked)} className="size-4.5 shrink-0 accent-[var(--accent)]" />
          {text.refuse}
        </label>
      </form>

      <div className="sheet grid place-items-center bg-canvas p-3 sm:p-6 lg:col-start-1 lg:row-span-2 lg:row-start-1">
        <Drawing key={`wide-${path}`} diagram={PURCHASE.wide} marks={marks} className="max-md:hidden" />
        <Drawing key={`tall-${path}`} diagram={PURCHASE.tall} marks={marks} className="max-w-md md:hidden" />
      </div>

      <div className="border-line bg-panel px-5 pt-4 pb-5 max-lg:border-t lg:col-start-2 lg:min-h-80 lg:border-t lg:border-l">
        <p role="status" className="font-semibold">{conclusionOf(result, nameOf)}</p>
        <ol className="mt-3 grid gap-2.5">
          {steps.map((step, i) => (
            <li key={step.nodeId} className="flex gap-3 text-sm">
              <span aria-hidden className="min-w-3 text-right text-ink-soft tabular-nums">{i + 1}</span>
              <span className="min-w-0">
                <span className={cn("block font-medium", step.failure && "text-removed")}>{nameOf(step.nodeId)}</span>
                <span className="block text-ink-soft">{reasonOf(step, nameOf)}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

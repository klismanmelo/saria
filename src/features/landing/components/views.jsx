"use client";

import { Tabs } from "radix-ui";
import { Drawing } from "./drawing.jsx";
import { VIEWS } from "../examples.js";
import { t } from "#src/messages/pt-br.js";

const text = t.landing.views;

/** A mesma loja em cada um dos outros tipos de diagrama. */
export function Views() {
  return (
    <Tabs.Root defaultValue="architecture" orientation="vertical" className="mt-10 grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-10">
      <Tabs.List aria-label={text.label} className="grid content-start max-lg:grid-cols-2 max-lg:gap-x-4 max-sm:grid-cols-1">
        {Object.keys(VIEWS).map((type) => (
          <Tabs.Trigger
            key={type}
            value={type}
            className="border-l-[3px] border-line py-3 pr-2 pl-4 text-left text-ink-soft hover:text-ink data-[state=active]:border-accent data-[state=active]:text-ink"
          >
            <span className="block text-heading font-semibold">{t.diagram.types[type].name}</span>
            <span className="block">{text.answers[type]}</span>
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {Object.entries(VIEWS).map(([type, diagram]) => (
        <Tabs.Content key={type} value={type} aria-label={text.described[type]} className="sheet grid min-w-0 items-center overflow-x-auto rounded-panel border border-line bg-canvas p-3 sm:p-6 lg:h-[30rem]">
          <Drawing diagram={diagram} className="mx-auto max-h-full max-w-4xl min-w-[38rem]" />
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}

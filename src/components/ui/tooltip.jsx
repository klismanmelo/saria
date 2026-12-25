"use client";

import { Tooltip as Primitive } from "radix-ui";

export const TooltipProvider = ({ children }) => (
  <Primitive.Provider delayDuration={400}>{children}</Primitive.Provider>
);

/** Dica curta, com o atalho quando existe. Nunca é o único rótulo de um botão. */
export function Tooltip({ label, shortcut, side = "bottom", children }) {
  return (
    <Primitive.Root>
      <Primitive.Trigger asChild>{children}</Primitive.Trigger>
      <Primitive.Portal>
        <Primitive.Content
          side={side}
          sideOffset={6}
          className="z-50 flex items-center gap-2 rounded-control bg-ink px-2.5 py-1.5 text-sm text-canvas"
        >
          {label}
          {shortcut && <kbd className="font-sans opacity-75">{shortcut}</kbd>}
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}

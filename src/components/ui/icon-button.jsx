"use client";

import { Button } from "./button.jsx";
import { Tooltip } from "./tooltip.jsx";

/** Botão só com ícone: o rótulo aparece na dica e para leitores de tela. */
export function IconButton({ label, shortcut, icon: Icon, side, ...props }) {
  return (
    <Tooltip label={label} shortcut={shortcut} side={side}>
      <Button variant="ghost" size="icon" aria-label={label} {...props}>
        <Icon aria-hidden className="size-4.5" />
      </Button>
    </Tooltip>
  );
}

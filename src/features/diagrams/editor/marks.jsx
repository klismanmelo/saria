import { Check, Minus, Pencil, Plus, X } from "lucide-react";
import { cn } from "#src/lib/cn.js";
import { t } from "#src/messages/pt-br.js";

/** Cor, ícone e texto juntos: a cor nunca é o único sinal. */
export const MARKS = {
  added: { icon: Plus, color: "var(--created)", stroke: "stroke-created", text: "text-created" },
  changed: { icon: Pencil, color: "var(--changed)", stroke: "stroke-changed", text: "text-changed" },
  removed: { icon: Minus, color: "var(--removed)", stroke: "stroke-removed", text: "text-removed" },
  visited: { icon: Check, color: "var(--created)", stroke: "stroke-created", text: "text-created" },
  failed: { icon: X, color: "var(--removed)", stroke: "stroke-removed", text: "text-removed" },
};

export function MarkBadge({ mark, iconOnly = false, className }) {
  const { icon: Icon, text } = MARKS[mark];
  return (
    <span className={cn("inline-flex h-5 items-center gap-1 rounded-control border border-current bg-canvas px-1 text-xs font-semibold", text, className)}>
      <Icon aria-hidden className="size-3" strokeWidth={3} />
      <span className={cn(iconOnly && "sr-only")}>{t.diagram.marks[mark]}</span>
    </span>
  );
}

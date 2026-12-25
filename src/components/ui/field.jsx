"use client";

import { useId } from "react";
import { cn } from "#src/lib/cn.js";

/** Campo com rótulo, ajuda e erro ligados para leitores de tela. */
export function Field({ label, hint, error, multiline = false, className, ...props }) {
  const id = useId();
  const Control = multiline ? "textarea" : "input";
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className={cn("grid gap-1.5", className)}>
      <label htmlFor={id} className="font-medium">{label}</label>
      <Control
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={cn(
          "w-full rounded-control border border-control bg-canvas px-3 text-ink aria-invalid:border-removed",
          multiline ? "min-h-24 resize-y py-2" : "h-10",
        )}
        {...props}
      />
      {hint && <p id={`${id}-hint`} className="text-sm text-ink-soft">{hint}</p>}
      {error && <p id={`${id}-error`} className="text-sm text-removed">{error}</p>}
    </div>
  );
}

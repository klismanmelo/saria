"use client";

import { useEffect, useRef } from "react";
import { LABEL_MAX } from "#src/domain/diagrams/schema.js";
import { t } from "#src/messages/pt-br.js";

/** Edição do rótulo no próprio desenho. Enter confirma, Esc cancela. */
export function LabelInput({ value, onDone, className }) {
  const ref = useRef(/** @type {HTMLTextAreaElement | null} */ (null));
  const finished = useRef(false);

  useEffect(() => {
    const focus = () => {
      if (document.activeElement === ref.current) return;
      ref.current?.focus({ preventScroll: true });
      ref.current?.select();
    };
    focus();
    // O React Flow esconde um nó novo até medi-lo, e aí o foco só pega depois.
    const frame = requestAnimationFrame(focus);
    return () => cancelAnimationFrame(frame);
  }, []);

  const finish = (next, refocus) => {
    if (finished.current) return;
    finished.current = true;
    const host = refocus ? /** @type {HTMLElement | null} */ (ref.current?.closest(".react-flow__node")) : null;
    onDone(next);
    host?.focus({ preventScroll: true });
  };

  return (
    <textarea
      ref={ref}
      defaultValue={value}
      maxLength={LABEL_MAX}
      rows={1}
      aria-label={t.diagram.editor.label}
      className={`nodrag nopan nowheel field-sizing-content resize-none rounded-control bg-raised px-1 text-ink outline-2 outline-accent-ink ${className}`}
      onBlur={(event) => finish(event.target.value.trim(), false)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
          event.preventDefault();
          finish(event.currentTarget.value.trim(), true);
        } else if (event.key === "Escape") finish(null, true);
      }}
    />
  );
}

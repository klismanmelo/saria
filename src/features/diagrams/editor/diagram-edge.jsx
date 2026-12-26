"use client";

import { BaseEdge, EdgeLabelRenderer, useReactFlow } from "@xyflow/react";
import { memo, useState } from "react";
import { useEditor, useEditorState } from "./context.js";
import { LabelInput } from "./label-input.jsx";
import { MARKS, MarkBadge } from "./marks.jsx";
import { messageIndexAt, moveMessage } from "#src/domain/diagrams/sequence.js";
import { cn } from "#src/lib/cn.js";
import { t } from "#src/messages/pt-br.js";

export const DiagramEdge = memo(function DiagramEdge({ id, data, selected }) {
  const { edge, route, ordered, tree, mark } = data;
  const { store, editable } = useEditor();
  const { screenToFlowPosition } = useReactFlow();
  const editing = useEditorState((state) => state.editing === id);
  const [lift, setLift] = useState(/** @type {number | null} */ (null));
  const message = edge.props.message;
  const self = ordered && edge.source === edge.target;
  const marker = message === "async" || message === "reply" ? "open" : "arrow";
  // O caminho percorrido já aparece no traço e nas etapas.
  const badge = mark && mark !== "visited";
  const visible = badge || edge.label || editing || (ordered && selected);

  const finishEdit = (label) => {
    store.edit(null);
    if (label !== null && label !== edge.label) store.commit([{ op: "edge.update", id, patch: { label } }]);
  };

  // No diagrama de sequência, arrastar o rótulo muda a ordem da mensagem.
  const drag = ordered && editable && !editing && {
    onPointerDown: (event) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      setLift(0);
    },
    onPointerMove: (event) => {
      if (lift !== null) setLift(screenToFlowPosition({ x: event.clientX, y: event.clientY }).y - route.label.y);
    },
    onPointerUp: () => {
      if (lift === null) return;
      setLift(null);
      const { diagram } = store.getState();
      if (Math.abs(lift) > 12) store.commit(moveMessage(diagram, id, messageIndexAt(diagram, route.label.y + lift)));
    },
    onPointerCancel: () => setLift(null),
  };
  const anchor = self ? "translate(0, -50%)" : ordered ? "translate(-50%, -100%)" : "translate(-50%, -50%)";

  return (
    <>
      <BaseEdge
        id={id}
        path={route.path}
        interactionWidth={18}
        markerEnd={tree ? undefined : `url(#saria-${selected ? "selected-" : mark ? `${mark}-` : ""}${marker})`}
        className="edge-line"
        style={{
          stroke: selected ? "var(--accent-ink)" : mark ? MARKS[mark].color : "var(--control)",
          strokeWidth: selected || mark ? 2.5 : 1.5,
          strokeDasharray: message === "reply" || mark === "removed" ? "6 4" : undefined,
        }}
      />
      {visible && (
        <EdgeLabelRenderer>
          <div
            className={cn(
              "nodrag nopan pointer-events-auto absolute max-w-[190px] rounded-control bg-canvas px-1 text-center text-[13px] leading-[1.3] break-words",
              selected ? "text-accent-ink" : "text-ink",
              drag && "cursor-ns-resize touch-none",
              lift !== null && "opacity-80",
            )}
            style={{ transform: `${anchor} translate(${route.label.x}px, ${route.label.y + (lift ?? 0)}px)`, zIndex: 300 }}
            onClick={() => store.select({ edges: [id] })}
            onDoubleClick={() => editable && store.edit(id)}
            {...drag}
          >
            {editing ? <LabelInput value={edge.label} onDone={finishEdit} className="min-w-24 text-center" /> : (
              <>
                {badge && <MarkBadge mark={mark} iconOnly={Boolean(edge.label)} className="mr-1 align-middle" />}
                <span className={cn(mark === "removed" && "line-through")}>{edge.label || (badge ? "" : t.diagram.editor.untitled)}</span>
              </>
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});

/** Pontas de seta usadas pelas conexões. */
export const EdgeMarkers = () => (
  <svg aria-hidden className="absolute size-0">
    <defs>
      {[["saria-", "var(--control)"], ["saria-selected-", "var(--accent-ink)"], ...Object.entries(MARKS).map(([mark, { color }]) => [`saria-${mark}-`, color])].map(([prefix, color]) => (
        <g key={prefix}>
          <marker id={`${prefix}arrow`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
            <path d="M0 1L9 5L0 9Z" fill={color} />
          </marker>
          <marker id={`${prefix}open`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
            <path d="M1 1L9 5L1 9" fill="none" stroke={color} strokeWidth="1.5" />
          </marker>
        </g>
      ))}
    </defs>
  </svg>
);

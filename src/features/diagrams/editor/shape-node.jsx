"use client";

import { Handle, NodeResizer, Position } from "@xyflow/react";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { memo } from "react";
import { LabelInput } from "./label-input.jsx";
import { MARKS, MarkBadge } from "./marks.jsx";
import { useEditor, useEditorState } from "./context.js";
import { shapePath, textArea } from "#src/domain/diagrams/geometry.js";
import { TYPES, kindOf } from "#src/domain/diagrams/types.js";
import { captionOf } from "#src/features/diagrams/svg.js";
import { cn } from "#src/lib/cn.js";
import { t } from "#src/messages/pt-br.js";

const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left];

/** Um nó de qualquer tipo: a forma vem do registro, igual à da exportação. */
export const ShapeNode = memo(function ShapeNode({ id, data, selected }) {
  const { node, type, height, resizable, mark } = data;
  const { store, editable, diagrams, diagramHref } = useEditor();
  const editing = useEditorState((state) => state.editing === id);
  const definition = kindOf(type, node.kind);
  if (!definition) return null;

  const { ordered } = TYPES[type];
  const { container, shape } = definition;
  const { width } = node.size;
  const { outline, detail, dashed } = shapePath(shape, width, height);
  const area = textArea(shape, width, height);
  const caption = captionOf(type, node);
  const stroke = selected ? "stroke-accent-ink" : mark ? MARKS[mark].stroke : "stroke-control";
  const linked = node.linkedDiagramId && diagrams.find((diagram) => diagram.id === node.linkedDiagramId);

  const finishEdit = (label) => {
    store.edit(null);
    if (label !== null && label !== node.label) store.commit([{ op: "node.update", id, patch: { label } }]);
  };

  return (
    <div className="pointer-events-auto relative" data-mark={mark} style={{ width, height }}>
      {resizable && selected && (
        <NodeResizer minWidth={60} minHeight={36} lineClassName="!border-accent" handleClassName="!size-2.5 !rounded-none" onResizeEnd={(_, box) => data.onResize(id, box)} />
      )}
      <svg aria-hidden width={width} height={height} className={cn("absolute inset-0 overflow-visible", mark === "removed" && "opacity-60")}>
        <path
          d={outline}
          className={cn(container ? "fill-panel/50" : "fill-panel", stroke)}
          strokeWidth={(definition.outgoing === false ? 3 : 1.5) + (selected || mark ? 1 : 0)}
          strokeDasharray={dashed || mark === "removed" ? "6 4" : undefined}
        />
        {detail && <path d={detail} fill="none" strokeWidth={1.5} className={stroke} />}
      </svg>
      <div
        className={cn("absolute flex flex-col overflow-hidden leading-[1.3]", container ? "items-start justify-center font-medium" : "items-center justify-center text-center")}
        style={{ left: area.x, top: area.y, width: area.width, height: area.height }}
      >
        {editing ? (
          <LabelInput value={node.label} onDone={finishEdit} className="max-h-full w-full font-medium text-inherit" />
        ) : (
          <span className={cn("max-w-full font-medium break-words whitespace-pre-line", container && "truncate", mark === "removed" && "line-through", !node.label && "text-ink-soft")}>
            {node.label || (caption ? "" : t.diagram.kinds[node.kind])}
          </span>
        )}
        {caption && !editing && <span className="max-w-full truncate text-[13px] text-ink-soft">{caption}</span>}
      </div>
      {mark && <MarkBadge mark={mark} className={cn("absolute", shape === "diamond" ? "top-1/4 left-1/4 -translate-x-1/2 -translate-y-1/2" : "-top-3 -left-2")} />}
      {linked && (
        <Link
          href={diagramHref(linked.id)}
          aria-label={`${t.diagram.editor.openLinked}: ${linked.name}`}
          title={linked.name}
          className="nodrag absolute -top-3 -right-3 grid size-6 place-items-center rounded-control bg-accent text-on-accent"
        >
          <ArrowUpRight aria-hidden className="size-4" />
        </Link>
      )}
      {SIDES.map((side) => (
        <Handle
          key={side}
          id={side}
          type="source"
          position={side}
          isConnectable={editable && !(definition.outgoing === false && definition.incoming === false)}
          className="!size-2.5 !rounded-full !border-2 !border-canvas !bg-accent"
        />
      ))}
      {ordered && (
        <svg aria-hidden className="pointer-events-none absolute left-1/2 overflow-visible" width={1} height={1} style={{ top: height }}>
          <path d={`M0 0V${data.lifeline}`} className="stroke-control" strokeDasharray="4 4" />
        </svg>
      )}
    </div>
  );
});

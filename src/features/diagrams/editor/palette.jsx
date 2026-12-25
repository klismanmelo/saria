"use client";

import { DRAG_TYPE } from "./canvas.jsx";
import { useEditorState } from "./context.js";
import { Tooltip } from "#src/components/ui/tooltip.jsx";
import { shapePath } from "#src/domain/diagrams/geometry.js";
import { TYPES } from "#src/domain/diagrams/types.js";
import { t } from "#src/messages/pt-br.js";

/** Miniatura da forma, desenhada com o mesmo contorno do canvas. */
export function ShapeIcon({ shape, thick = false }) {
  const [width, height] = shape === "diamond" || shape === "person" ? [22, 22] : shape === "cylinder" ? [20, 22] : [26, 16];
  const { outline, detail, dashed } = shapePath(shape, width * 4, height * 4);
  return (
    <svg aria-hidden width={width + 2} height={height + 2} viewBox={`-4 -4 ${width * 4 + 8} ${height * 4 + 8}`} className="fill-none stroke-current">
      <path d={outline} strokeWidth={thick ? 13 : 6} strokeDasharray={dashed ? "14 9" : undefined} />
      {shape === "group" && <path d="M12 16H48" strokeWidth={6} />}
      {detail && <path d={detail} strokeWidth={6} />}
    </svg>
  );
}

export function Palette({ onAdd }) {
  const type = useEditorState((state) => state.diagram.type);
  return (
    <div
      role="toolbar"
      aria-label={t.diagram.editor.elements}
      aria-orientation="vertical"
      className="absolute top-3 left-3 z-10 grid gap-0.5 rounded-panel border border-line bg-panel p-1 shadow-float"
    >
      {Object.entries(TYPES[type].kinds).map(([kind, { shape, outgoing }], i) => (
        <Tooltip key={kind} label={t.diagram.kinds[kind]} shortcut={String(i + 1)} side="right">
          <button
            type="button"
            draggable
            aria-label={t.diagram.editor.addKind(t.diagram.kinds[kind])}
            className="grid size-10 cursor-grab place-items-center rounded-control text-ink-soft hover:bg-raised hover:text-ink"
            onClick={() => onAdd(kind)}
            onDragStart={(event) => {
              event.dataTransfer.setData(DRAG_TYPE, kind);
              event.dataTransfer.effectAllowed = "copy";
            }}
          >
            <ShapeIcon shape={shape} thick={outgoing === false} />
          </button>
        </Tooltip>
      ))}
    </div>
  );
}

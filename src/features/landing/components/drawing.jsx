import { useId } from "react";
import { boundsOf, depths, shapePath, textArea } from "#src/domain/diagrams/geometry.js";
import { TYPES, kindOf } from "#src/domain/diagrams/types.js";
import { captionOf, sceneOf } from "#src/features/diagrams/svg.js";
import { cn } from "#src/lib/cn.js";

const MARGIN = 16;
const NONE = new Map();

/**
 * Um diagrama só de leitura, com as mesmas formas e rotas do editor e as cores
 * do tema. `marks` diz em que passo cada item foi percorrido.
 * @param {{ diagram: import("#src/domain/diagrams/schema.js").Diagram, marks?: Map<string, { step: number, failed?: boolean }>, className?: string }} props
 */
export function Drawing({ diagram, marks = NONE, className }) {
  const prefix = useId();
  const { rects, routes, height } = sceneOf(diagram);
  const { tree, ordered } = TYPES[diagram.type];
  const bounds = boundsOf(rects.values());
  const total = height ?? bounds.height;
  const depth = depths(diagram);
  const isGroup = ({ kind }) => Boolean(kindOf(diagram.type, kind).container);
  const groups = diagram.nodes.filter(isGroup).sort((a, b) => depth.get(a.id) - depth.get(b.id));
  const node = (item) => <Node key={item.id} {...{ type: diagram.type, node: item, rect: rects.get(item.id), mark: marks.get(item.id) }} />;

  return (
    <svg
      aria-hidden
      viewBox={`${bounds.x - MARGIN} ${bounds.y - MARGIN} ${bounds.width + MARGIN * 2} ${total + MARGIN * 2}`}
      className={cn("block h-auto w-full text-[15px]", className)}
    >
      <defs>
        <Arrow id={`${prefix}arrow`} className="fill-control" />
        <Arrow id={`${prefix}visited`} className="fill-created" />
        <marker id={`${prefix}open`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
          <path d="M1 1L9 5L1 9" fill="none" strokeWidth="1.5" className="stroke-control" />
        </marker>
      </defs>
      {groups.map(node)}
      {ordered && [...rects].map(([id, { x, y, width, height: h }]) => (
        <path key={id} d={`M${x + width / 2} ${y + h}V${total}`} strokeDasharray="4 4" className="stroke-control" />
      ))}
      {diagram.edges.map(({ id, props }) => {
        const { path } = routes.get(id);
        const mark = marks.get(id);
        const head = props.message === "async" || props.message === "reply" ? "open" : "arrow";
        return (
          <g key={id} fill="none">
            <path d={path} strokeWidth="1.5" className="stroke-control" strokeDasharray={props.message === "reply" ? "6 4" : undefined} markerEnd={tree ? undefined : `url(#${prefix}${head})`} />
            {mark && <path d={path} pathLength="1" strokeWidth="2.5" className="trace-edge stroke-created" style={{ "--step": mark.step }} markerEnd={`url(#${prefix}visited)`} />}
          </g>
        );
      })}
      {diagram.nodes.filter((item) => !isGroup(item)).map(node)}
      {diagram.edges.filter(({ label }) => label).map(({ id, label }) => {
        const { x, y } = routes.get(id).label;
        // O contorno na cor do fundo interrompe a linha atrás do rótulo.
        return <text key={id} x={x} y={ordered ? y - 4 : y + 5} textAnchor="middle" fontSize="14" strokeWidth="8" strokeLinejoin="round" paintOrder="stroke" className="fill-ink stroke-canvas">{label}</text>;
      })}
    </svg>
  );
}

const Arrow = ({ id, className }) => (
  <marker id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
    <path d="M0 0L10 5L0 10Z" className={className} />
  </marker>
);

function Node({ type, node, rect, mark }) {
  const definition = kindOf(type, node.kind);
  const { shape, container } = definition;
  const { outline, detail, dashed } = shapePath(shape, rect.width, rect.height);
  const area = textArea(shape, rect.width, rect.height);
  const caption = captionOf(type, node);
  const weight = definition.outgoing === false ? 3 : 1.5;
  const badge = shape === "diamond" ? { x: rect.width / 4 - 10, y: rect.height / 4 - 4 } : { x: 8, y: 2 };
  return (
    <g transform={`translate(${rect.x} ${rect.y})`}>
      <path d={outline} strokeWidth={weight} strokeDasharray={dashed ? "6 4" : undefined} className={cn("stroke-control", container ? "fill-panel/50" : "fill-panel")} />
      {detail && <path d={detail} fill="none" strokeWidth="1.5" className="stroke-control" />}
      <foreignObject {...area}>
        <div className={cn("flex h-full flex-col justify-center leading-[1.25] font-medium text-ink", container ? "items-start" : "items-center text-center")}>
          <span className="max-w-full">{node.label}</span>
          {caption && <span className="max-w-full text-[13px] font-normal text-ink-soft">{caption}</span>}
        </div>
      </foreignObject>
      {mark && (
        <g className={cn("trace-node", mark.failed ? "text-removed" : "text-created")} style={{ "--step": mark.step }} fill="none" stroke="currentColor" data-mark={mark.failed ? "failed" : "visited"}>
          <path d={outline} strokeWidth={weight + 1} />
          <g transform={`translate(${badge.x} ${badge.y})`} strokeWidth="2.5">
            <circle r="10" strokeWidth="1.5" className="fill-canvas" />
            <path d={mark.failed ? "M-3.5 -3.5L3.5 3.5M3.5 -3.5L-3.5 3.5" : "M-4.5 0L-1.5 3.5L4.5 -3"} />
          </g>
        </g>
      )}
    </g>
  );
}

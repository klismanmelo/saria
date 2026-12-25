"use client";

import { Background, ConnectionMode, MiniMap, ReactFlow, SelectionMode, useReactFlow } from "@xyflow/react";
import { useCallback, useMemo, useRef, useState } from "react";
import { addNode, connect, drop } from "./commands.js";
import { useEditor, useEditorState } from "./context.js";
import { DiagramEdge, EdgeMarkers } from "./diagram-edge.jsx";
import { createFlowElements } from "./flow-elements.js";
import { ShapeNode } from "./shape-node.jsx";
import { GRID, snap } from "#src/domain/diagrams/geometry.js";
import { connectionProblem } from "#src/domain/diagrams/rules.js";
import { COLUMN, moveParticipant } from "#src/domain/diagrams/sequence.js";
import { TYPES, kindOf } from "#src/domain/diagrams/types.js";
import { sceneOf } from "#src/features/diagrams/svg.js";
import { t } from "#src/messages/pt-br.js";

const nodeTypes = { shape: ShapeNode };
const edgeTypes = { diagram: DiagramEdge };
const text = t.diagram.editor;
const ariaLabels = {
  "node.a11yDescription.default": "Enter seleciona o elemento. As setas movem, F2 edita o rótulo e Delete exclui.",
  "node.a11yDescription.ariaLiveMessage": ({ x, y }) => `Elemento movido para ${Math.round(x)}, ${Math.round(y)}`,
  "edge.a11yDescription.default": "Enter seleciona a conexão. F2 edita o rótulo e Delete exclui.",
  "minimap.ariaLabel": text.minimap,
  "handle.ariaLabel": text.connect,
};
const EMPTY = new Map();
/** Em diagramas pequenos o mapa só cobriria o desenho. */
const MINIMAP_FROM = 15;
const mapColor = ({ data }) => (kindOf(data.type, data.node.kind)?.container ? "var(--raised)" : "var(--control)");
export const DRAG_TYPE = "application/x-saria-kind";

export function Canvas({ onProblem }) {
  const { store, editable, marks } = useEditor();
  const diagram = useEditorState((state) => state.diagram);
  const selection = useEditorState((state) => state.selection);
  const { screenToFlowPosition } = useReactFlow();
  const [overrides, setOverrides] = useState(/** @type {import("./flow-elements.js").Overrides} */ (EMPTY));
  // Espelho síncrono: o fim do arraste pode chegar antes da nova renderização.
  const live = useRef(overrides);
  const dragging = useRef(false);
  const override = useCallback((next) => {
    live.current = next;
    setOverrides(next);
  }, []);

  const onResize = useCallback((id, { x, y, width, height }) => {
    override(EMPTY);
    const size = { width: snap(width), height: snap(height) };
    store.commit([{ op: "node.resize", id, size, position: { x: snap(x), y: snap(y) } }]);
  }, [store, override]);
  const toElements = useMemo(() => createFlowElements(onResize), [onResize]);
  const { nodes, edges } = useMemo(
    () => toElements(diagram, selection, overrides, editable, marks),
    [toElements, diagram, selection, overrides, editable, marks],
  );

  const applySelection = (kind, changes) => {
    if (changes.length === 0) return;
    const current = store.getState().selection;
    const ids = new Set(current[kind]);
    for (const { id, selected } of changes) {
      if (selected) ids.add(id);
      else ids.delete(id);
    }
    store.select({ ...current, [kind]: [...ids] });
  };

  function onNodesChange(changeset) {
    applySelection("nodes", changeset.getByType("select"));
    const moves = changeset.getByType("position").filter((change) => change.position);
    const sizes = changeset.getByType("dimensions").filter((change) => change.resizing && change.dimensions);
    if (!editable || (moves.length === 0 && sizes.length === 0)) return;
    if (dragging.current || sizes.length) {
      const next = new Map(live.current);
      for (const { id, position } of moves) next.set(id, { ...next.get(id), ...position });
      for (const { id, dimensions } of sizes) next.set(id, { ...next.get(id), ...dimensions });
      override(next);
    } else nudge(moves);
  }

  /** Movimento pelas setas do teclado. */
  function nudge(moves) {
    const { diagram: current } = store.getState();
    if (TYPES[current.type].ordered) {
      const [{ id, position }] = moves;
      const rect = sceneOf(current).rects.get(id);
      if (!rect || Math.abs(position.x - rect.x) < 1) return;
      store.commit(moveParticipant(current, id, rect.x + (rect.width - COLUMN) / 2 + Math.sign(position.x - rect.x) * COLUMN));
      return;
    }
    store.commit(moves.map(({ id, position }) => ({ op: "node.move", id, position })), { merge: "nudge" });
  }

  const startDrag = () => {
    dragging.current = true;
  };
  function endDrag() {
    dragging.current = false;
    const positions = new Map([...live.current].map(([id, { x, y }]) => [id, { x, y }]));
    override(EMPTY);
    if (positions.size) store.commit(drop(store.getState().diagram, positions));
  }

  function link(source, target) {
    const { diagram: current } = store.getState();
    const problem = connectionProblem(current, { source, target });
    if (problem) return onProblem(problem);
    const { operation, id } = connect(current, source, target);
    store.commit([operation], { select: { edges: [id] }, edit: TYPES[current.type].ordered ? id : undefined });
  }

  /**
   * Soltar sobre um nó conecta a ele; no vazio, cria um nó já conectado. O nó sob
   * o ponteiro vale mais que a alça mais próxima, que pode ser de outro.
   */
  function onConnectEnd(event, state) {
    if (!state.fromNode) return;
    const source = state.fromNode.id;
    const point = "changedTouches" in event ? event.changedTouches[0] : event;
    const to = screenToFlowPosition({ x: point.clientX, y: point.clientY }, { snapToGrid: false });
    const { rects } = sceneOf(diagram);
    const under = diagram.nodes.findLast((node) => {
      const rect = rects.get(node.id);
      return !kindOf(diagram.type, node.kind).container && rect && to.x >= rect.x && to.x <= rect.x + rect.width && to.y >= rect.y && to.y <= rect.y + rect.height;
    });
    const target = under?.id ?? state.toNode?.id;
    // Voltar ao próprio nó desiste da conexão.
    if (target) return target === source ? undefined : link(source, target);
    if (TYPES[diagram.type].ordered) return;
    const { operations, nodes: created } = addNode(diagram, {
      kind: TYPES[diagram.type].defaultKind,
      center: to,
      connectFrom: source,
    });
    store.commit(operations, { select: { nodes: created }, edit: created[0] });
  }

  function onDrop(event) {
    const kind = event.dataTransfer.getData(DRAG_TYPE);
    if (!kind || !editable) return;
    event.preventDefault();
    const center = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    const { operations, nodes: created } = addNode(diagram, { kind, center });
    store.commit(operations, { select: { nodes: created }, edit: created[0] });
  }

  return (
    <>
      <EdgeMarkers />
      <ReactFlow
        aria-label={text.canvas}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        ariaLabelConfig={ariaLabels}
        onNodesChange={onNodesChange}
        onEdgesChange={(changeset) => applySelection("edges", changeset.getByType("select"))}
        onNodeDragStart={startDrag}
        onNodeDragStop={endDrag}
        onSelectionDragStart={startDrag}
        onSelectionDragStop={endDrag}
        onNodeDoubleClick={(_, { id }) => editable && store.edit(id)}
        onEdgeDoubleClick={(_, { id }) => editable && store.edit(id)}
        onConnectEnd={onConnectEnd}
        isValidConnection={({ source, target }) => connectionProblem(diagram, { source, target }) === null}
        onDragOver={(event) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
        }}
        onDrop={onDrop}
        connectionMode={ConnectionMode.Loose}
        connectOnClick={false}
        selectionMode={SelectionMode.Partial}
        nodesDraggable={editable}
        nodesConnectable={editable}
        edgesReconnectable={false}
        deleteKeyCode={null}
        zIndexMode="manual"
        elevateNodesOnSelect={false}
        elevateEdgesOnSelect={false}
        snapToGrid
        snapGrid={[GRID, GRID]}
        panOnScroll
        zoomOnDoubleClick={false}
        minZoom={0.1}
        maxZoom={2.5}
        fitView
        fitViewOptions={{ maxZoom: 1, padding: "10%" }}
      >
        <Background gap={20} size={1.5} />
        {nodes.length >= MINIMAP_FROM && <MiniMap nodeColor={mapColor} pannable zoomable width={160} height={110} className="hide-in-focus overflow-hidden rounded-panel border border-line max-md:hidden" />}
      </ReactFlow>
    </>
  );
}

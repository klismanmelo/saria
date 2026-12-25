import { depths } from "#src/domain/diagrams/geometry.js";
import { applyOperations } from "#src/domain/diagrams/operations.js";
import { COLUMN, moveParticipant } from "#src/domain/diagrams/sequence.js";
import { TYPES, kindOf } from "#src/domain/diagrams/types.js";
import { captionOf, sceneOf } from "#src/features/diagrams/svg.js";
import { t } from "#src/messages/pt-br.js";

/** @typedef {import("#src/domain/diagrams/schema.js").Diagram} Diagram */
/** @typedef {import("#src/domain/diagrams/schema.js").Point} Point */
/** @typedef {import("#src/domain/diagrams/schema.js").Size} Size */
/** @typedef {Map<string, Partial<Point & Size>>} Overrides mudança em curso, ainda não confirmada */

/** Aplica o arraste ou redimensionamento em curso só para desenhar. @param {Diagram} diagram @param {Overrides} overrides @returns {Diagram} */
function preview(diagram, overrides) {
  if (overrides.size === 0) return diagram;
  if (TYPES[diagram.type].ordered) {
    const [[id, { x = 0 }]] = overrides;
    const node = diagram.nodes.find((other) => other.id === id);
    if (!node) return diagram;
    const operations = moveParticipant(diagram, id, x + (node.size.width - COLUMN) / 2);
    return operations.length ? applyOperations(diagram, operations).diagram : diagram;
  }
  return {
    ...diagram,
    nodes: diagram.nodes.map((node) => {
      const change = overrides.get(node.id);
      if (!change) return node;
      const { x = node.position.x, y = node.position.y, width = node.size.width, height = node.size.height } = change;
      return { ...node, position: { x, y }, size: { width, height } };
    }),
  };
}

/**
 * Converte o diagrama para os elementos do React Flow. Guarda o que já
 * converteu e reaproveita o que não mudou, para só redesenhar o necessário.
 * @param {(id: string, box: Point & Size) => void} onResize
 */
export function createFlowElements(onResize) {
  /** @type {Map<string, { key: any[], value: any }>} */
  let cache = new Map();

  /**
   * @param {Diagram} diagram
   * @param {import("./store.js").Selection} selection
   * @param {Overrides} overrides
   * @param {boolean} editable
   * @param {ReadonlyMap<string, import("#src/domain/diagrams/proposal.js").Mark>} [marks]
   */
  return (diagram, selection, overrides, editable, marks) => {
    /** @param {string} id */
    const markLabel = (id) => (marks?.has(id) ? `, ${t.proposal.marks[marks.get(id) ?? ""]}` : "");
    const shown = preview(diagram, overrides);
    const { rects, routes, height: total } = sceneOf(shown);
    const depth = depths(shown);
    const selected = new Set([...selection.nodes, ...selection.edges]);
    const type = TYPES[shown.type];
    /** @type {typeof cache} */
    const next = new Map();
    /** @param {string} id @param {any[]} key @param {() => any} create */
    const reuse = (id, key, create) => {
      const known = cache.get(id);
      const entry = known && known.key.every((part, i) => part === key[i]) ? known : { key, value: create() };
      next.set(id, entry);
      return entry.value;
    };
    const resizable = editable && !type.ordered && selection.nodes.length === 1;

    const nodes = shown.nodes.map((node) => {
      const rect = rects.get(node.id) ?? { ...node.position, ...node.size };
      const position = type.ordered ? { x: overrides.get(node.id)?.x ?? rect.x, y: rect.y } : node.position;
      const lifeline = total === null ? 0 : total - rect.y - rect.height;
      const isSelected = selected.has(node.id);
      const original = overrides.size ? diagram.nodes.find((other) => other.id === node.id) : node;
      const key = [original, position.x, position.y, rect.width, rect.height, lifeline, isSelected, isSelected && resizable, depth.get(node.id), editable, marks?.get(node.id)];
      return reuse(node.id, key, () => {
        const definition = kindOf(shown.type, node.kind);
        const size = { width: rect.width, height: rect.height + lifeline };
        const name = t.diagram.kinds[node.kind];
        const caption = captionOf(shown.type, node);
        return {
          id: node.id,
          type: "shape",
          position,
          parentId: node.parentId ?? undefined,
          ...size,
          measured: size,
          selected: isSelected,
          // As conexões ficam entre os grupos e os demais nós.
          zIndex: definition?.container ? depth.get(node.id) : 200,
          style: { pointerEvents: "none" },
          ariaLabel: `${name}: ${node.label || t.diagram.editor.untitled}${caption && caption !== name ? `, ${caption}` : ""}${markLabel(node.id)}`,
          data: { mark: marks?.get(node.id), node, type: shown.type, height: rect.height, lifeline, resizable: isSelected && resizable, onResize },
        };
      });
    });
    const labels = new Map(shown.nodes.map((node) => [node.id, node.label || t.diagram.kinds[node.kind]]));
    const edges = shown.edges.map((edge) => {
      const route = routes.get(edge.id) ?? { path: "M0 0", label: { x: 0, y: 0 } };
      const ariaLabel = `${t.diagram.editor.connection}: ${labels.get(edge.source)} → ${labels.get(edge.target)}${edge.label ? `, ${edge.label}` : ""}${markLabel(edge.id)}`;
      return reuse(edge.id, [edge, route.path, selected.has(edge.id), ariaLabel], () => ({
        id: edge.id,
        type: "diagram",
        source: edge.source,
        target: edge.target,
        selected: selected.has(edge.id),
        zIndex: 100,
        ariaLabel,
        data: { mark: marks?.get(edge.id), edge, route, ordered: type.ordered, tree: type.tree },
      }));
    });
    cache = next;
    return { nodes, edges };
  };
}

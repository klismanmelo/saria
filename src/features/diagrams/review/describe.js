import { describeEdgeRuleChange, describeNodeRulesChange } from "#src/features/simulation/explain.js";
import { t } from "#src/messages/pt-br.js";

/** @typedef {import("#src/domain/diagrams/schema.js").Diagram} Diagram */
/** @typedef {import("#src/domain/diagrams/proposal.js").ProposalItem} ProposalItem */

/**
 * Nome e detalhes de cada item da proposta, em palavras: a revisão não pode
 * depender só do desenho.
 * @param {Diagram} before @param {ProposalItem[]} items
 */
export function describeItems(before, items) {
  const nodes = new Map(before.nodes.map((node) => [node.id, node]));
  const edges = new Map(before.edges.map((edge) => [edge.id, edge]));
  /** Rótulos novos, para citar o que ainda não existe. @type {Map<string, { id: string, label: string, kind: string }>} */
  const named = new Map(nodes);
  for (const { operations } of items) {
    for (const operation of operations) if (operation.op === "node.add") named.set(operation.node.id, operation.node);
  }
  /** Como cada elemento vai se chamar. */
  const renamed = new Map(named);
  for (const { operations } of items) {
    for (const operation of operations) {
      const node = operation.op === "node.update" && named.get(operation.id);
      if (node) renamed.set(node.id, { ...node, ...operation.patch });
    }
  }
  /** @param {string | null | undefined} id */
  const nameOf = (id, names = renamed) => {
    const node = names.get(id ?? "");
    return node ? node.label || t.diagram.kinds[node.kind] : "";
  };
  /** @param {string} from @param {string} to */
  const changed = (from, to) => `${from || t.proposal.empty} → ${to || t.proposal.empty}`;
  /** @param {unknown} value */
  const shown = (value) => (value === undefined || value === null ? "" : (t.diagram.fields[String(value)] ?? String(value)));
  /** @param {Record<string, unknown>} old @param {Record<string, unknown>} patch */
  const propChanges = (old, patch) =>
    Object.entries(patch).map(([key, value]) =>
      key === "order" ? t.proposal.reordered : `${t.diagram.fields[key]}: ${changed(shown(old[key]), shown(value))}`,
    );

  /** @param {ProposalItem} item */
  const describe = (item) => {
    /** @type {string[]} */
    const details = [];
    let name = "";
    let kind = t.diagram.editor.connection;
    if (item.target === "node") {
      name = nameOf(item.id, named);
      kind = t.diagram.kinds[named.get(item.id)?.kind ?? ""] ?? "";
      const old = nodes.get(item.id);
      for (const operation of item.operations) {
        if (operation.op === "node.add") {
          if (operation.node.parentId) details.push(t.proposal.inside(nameOf(operation.node.parentId)));
          details.push(...added(operation.node.props));
        } else if (operation.op === "node.setParent") {
          details.push(operation.parentId ? t.proposal.inside(nameOf(operation.parentId)) : t.proposal.outside);
        } else if (operation.op === "node.update" && old) {
          const { label, kind: nextKind, props, behavior } = operation.patch;
          if (label !== undefined) details.push(`${t.diagram.editor.label}: ${changed(old.label, label)}`);
          if (nextKind) details.push(`${t.diagram.editor.kind}: ${changed(t.diagram.kinds[old.kind], t.diagram.kinds[nextKind])}`);
          details.push(...propChanges(old.props, props ?? {}));
          if (behavior !== undefined) details.push(...describeNodeRulesChange(old.behavior, behavior));
        }
      }
    } else {
      const old = edges.get(item.id);
      const fresh = item.operations.flatMap((operation) => (operation.op === "edge.add" ? [operation.edge] : []))[0];
      const edge = fresh ?? old;
      name = `${nameOf(edge?.source)} → ${nameOf(edge?.target)}`;
      if (edge?.label) details.push(`${t.diagram.editor.label}: ${edge.label}`);
      if (fresh) details.push(...added(fresh.props));
      for (const operation of item.operations) {
        if (operation.op !== "edge.update" || !old) continue;
        details.length = 0;
        const { label, source, target, props, behavior } = operation.patch;
        if (label !== undefined) details.push(`${t.diagram.editor.label}: ${changed(old.label, label)}`);
        if (source) details.push(`${t.diagram.editor.from}: ${changed(nameOf(old.source), nameOf(source))}`);
        if (target) details.push(`${t.diagram.editor.to}: ${changed(nameOf(old.target), nameOf(target))}`);
        details.push(...propChanges(old.props, props ?? {}));
        if (behavior !== undefined) details.push(describeEdgeRuleChange(old.behavior, behavior));
      }
    }
    return { name, kind, details };
  };
  /** @param {Record<string, unknown>} props */
  function added(props) {
    return Object.entries(props).flatMap(([key, value]) =>
      key === "order" || (key === "message" && value === "sync") ? [] : [`${t.diagram.fields[key]}: ${shown(value)}`],
    );
  }
  return new Map(items.map((item) => [item.key, describe(item)]));
}

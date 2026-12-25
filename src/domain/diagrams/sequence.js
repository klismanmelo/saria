/**
 * No diagrama de sequência a ordem é o que importa. A posição na tela é
 * calculada: participantes pela ordem horizontal, mensagens por `props.order`.
 */

/** @typedef {import("./schema.js").Diagram} Diagram */
/** @typedef {import("./schema.js").DiagramEdge} DiagramEdge */
/** @typedef {import("./schema.js").Operation} Operation */

export const COLUMN = 240;
export const ROW = 60;
const HEADER_GAP = 52;

/** @param {DiagramEdge} edge */
const orderOf = (edge) => (typeof edge.props.order === "number" ? edge.props.order : 0);

/** Mensagens de cima para baixo. O id desempata, para todos verem a mesma ordem. @param {Diagram} diagram */
export const orderedMessages = (diagram) =>
  diagram.edges.toSorted((a, b) => orderOf(a) - orderOf(b) || (a.id < b.id ? -1 : 1));

/** Participantes da esquerda para a direita. @param {Diagram} diagram */
export const orderedParticipants = (diagram) =>
  diagram.nodes.toSorted((a, b) => a.position.x - b.position.x || (a.id < b.id ? -1 : 1));

/** @param {Diagram} diagram */
export function sequenceLayout(diagram) {
  const participants = orderedParticipants(diagram);
  const header = Math.max(0, ...participants.map((node) => node.size.height));
  const messages = orderedMessages(diagram);
  const height = header + HEADER_GAP + Math.max(1, messages.length) * ROW;
  /** @type {Map<string, import("./schema.js").Rect>} */
  const columns = new Map(
    participants.map((node, i) => [
      node.id,
      { x: i * COLUMN + (COLUMN - node.size.width) / 2, y: header - node.size.height, ...node.size },
    ]),
  );
  /** @param {string} id */
  const lifeline = (id) => {
    const rect = columns.get(id);
    return rect ? rect.x + rect.width / 2 : 0;
  };
  const rows = messages.map((edge, i) => ({
    id: edge.id,
    y: header + HEADER_GAP + i * ROW,
    from: lifeline(edge.source),
    to: lifeline(edge.target),
    self: edge.source === edge.target,
  }));
  return { columns, rows, header, height };
}

/** @typedef {ReturnType<typeof sequenceLayout>["rows"][number]} MessageRow */

/** @param {MessageRow} row @returns {import("./geometry.js").Route} */
export const messageRoute = ({ from, to, y, self }) =>
  self
    ? { path: `M${from} ${y - 8}H${from + 48}V${y + 16}H${from}`, label: { x: from + 56, y: y + 4 } }
    : { path: `M${from} ${y}H${to}`, label: { x: (from + to) / 2, y: y - 6 } };

/** Índice da mensagem para uma altura na tela. @param {Diagram} diagram @param {number} y */
export function messageIndexAt(diagram, y) {
  const { header } = sequenceLayout(diagram);
  return Math.max(0, Math.round((y - header - HEADER_GAP) / ROW));
}

/** Ordem de uma mensagem nova, depois de todas. @param {Diagram} diagram */
export const nextOrder = (diagram) => Math.max(0, ...diagram.edges.map(orderOf)) + 1;

/**
 * Leva uma mensagem para outro lugar na ordem. Usa um valor entre os vizinhos,
 * então altera só ela; renumera tudo apenas quando não há mais espaço.
 * @param {Diagram} diagram @param {string} id @param {number} index @returns {Operation[]}
 */
export function moveMessage(diagram, id, index) {
  const all = orderedMessages(diagram);
  const current = all.findIndex((edge) => edge.id === id);
  const others = all.filter((edge) => edge.id !== id);
  const position = Math.min(Math.max(index, 0), others.length);
  if (current === -1 || current === position) return [];
  const before = position === 0 ? orderOf(others[0]) - 2 : orderOf(others[position - 1]);
  const after = position === others.length ? before + 2 : orderOf(others[position]);
  if (after - before > 1e-6) return [setOrder(id, (before + after) / 2)];
  return others.toSpliced(position, 0, all[current]).map((edge, i) => setOrder(edge.id, i + 1));
}

/** @param {string} id @param {number} order @returns {Operation} */
const setOrder = (id, order) => ({ op: "edge.update", id, patch: { props: { order } } });

/**
 * Leva um participante para a coluna sob `x` e deixa todos em colunas exatas.
 * @param {Diagram} diagram @param {string} id @param {number} x @returns {Operation[]}
 */
export function moveParticipant(diagram, id, x) {
  const all = orderedParticipants(diagram);
  const moved = all.find((node) => node.id === id);
  if (!moved) return [];
  const others = all.filter((node) => node.id !== id);
  const index = Math.min(Math.max(Math.round(x / COLUMN), 0), others.length);
  return others
    .toSpliced(index, 0, moved)
    .map((node, i) => ({ node, x: i * COLUMN }))
    .filter(({ node, x: column }) => node.position.x !== column)
    .map(({ node, x: column }) => ({ op: "node.move", id: node.id, position: { x: column, y: 0 } }));
}

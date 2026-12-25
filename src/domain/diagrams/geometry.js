import { kindOf } from "./types.js";

/**
 * Formas e rotas em coordenadas do diagrama. O canvas e a exportação usam estas
 * mesmas funções, para o arquivo exportado ser igual ao que se vê.
 */

/** @typedef {import("./schema.js").Diagram} Diagram */
/** @typedef {import("./schema.js").Point} Point */
/** @typedef {import("./schema.js").Rect} Rect */
/** @typedef {import("./types.js").Shape} Shape */
/** @typedef {{ path: string, label: Point }} Route */

export const GRID = 10;
const CORNER = 8;
const DETOUR = 32;

/** @param {number} value */
export const snap = (value) => Math.round(value / GRID) * GRID;

/** Retângulo absoluto de cada nó, somando a posição dos grupos. @param {Diagram} diagram */
export function absoluteRects(diagram) {
  const byId = new Map(diagram.nodes.map((node) => [node.id, node]));
  /** @type {Map<string, Rect>} */
  const rects = new Map();
  /** @param {import("./schema.js").DiagramNode} node @returns {Rect} */
  const resolve = (node) => {
    const known = rects.get(node.id);
    if (known) return known;
    const parent = node.parentId === null ? undefined : byId.get(node.parentId);
    const origin = parent ? resolve(parent) : { x: 0, y: 0 };
    const rect = { x: origin.x + node.position.x, y: origin.y + node.position.y, ...node.size };
    rects.set(node.id, rect);
    return rect;
  };
  diagram.nodes.forEach(resolve);
  return rects;
}

/** Profundidade do grupo, para desenhar os de fora primeiro. @param {Diagram} diagram */
export function depths(diagram) {
  const byId = new Map(diagram.nodes.map((node) => [node.id, node]));
  /** @type {Map<string, number>} */
  const result = new Map();
  /** @param {string} id @returns {number} */
  const depth = (id) => {
    const parentId = byId.get(id)?.parentId;
    const value = result.get(id) ?? (parentId ? depth(parentId) + 1 : 0);
    result.set(id, value);
    return value;
  };
  for (const node of diagram.nodes) depth(node.id);
  return result;
}

/** O menor retângulo que contém todos. @param {Iterable<Rect>} rects @returns {Rect | null} */
export function boundsOf(rects) {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y, width, height } of rects) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + width);
    bottom = Math.max(bottom, y + height);
  }
  return left === Infinity ? null : { x: left, y: top, width: right - left, height: bottom - top };
}

/** @param {Rect} rect @returns {Point} */
export const centerOf = ({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 });

/** Grupo mais interno sob um ponto. @param {Diagram} diagram @param {Point} point @param {Set<string>} [ignored] */
export function containerAt(diagram, point, ignored = new Set()) {
  const rects = absoluteRects(diagram);
  const depth = depths(diagram);
  let found = null;
  for (const node of diagram.nodes) {
    const rect = rects.get(node.id);
    if (!rect || ignored.has(node.id) || !kindOf(diagram.type, node.kind)?.container) continue;
    const inside = point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height;
    if (inside && (found === null || (depth.get(node.id) ?? 0) > (depth.get(found) ?? 0))) found = node.id;
  }
  return found;
}

/**
 * Contorno de uma forma, com origem em 0,0. `detail` é traço sem preenchimento.
 * @param {Shape} shape @param {number} w @param {number} h
 * @returns {{ outline: string, detail?: string, dashed?: boolean }}
 */
export function shapePath(shape, w, h) {
  switch (shape) {
    case "pill":
      return { outline: rounded(w, h, h / 2) };
    case "topic":
      return { outline: rounded(w, h, 12) };
    case "diamond":
      return { outline: `M${w / 2} 0L${w} ${h / 2}L${w / 2} ${h}L0 ${h / 2}Z` };
    case "slanted":
      return { outline: `M16 0H${w}L${w - 16} ${h}H0Z` };
    case "dashed":
      return { outline: rounded(w, h, 4), dashed: true };
    case "group":
      return { outline: rounded(w, h, 6), dashed: true };
    case "window":
      return { outline: rounded(w, h, 4), detail: `M0 14H${w}M8 7H9M14 7H15M20 7H21` };
    case "server":
      return { outline: rounded(w, h, 4), detail: `M12 0V${h}` };
    case "hexagon":
      return { outline: `M14 0H${w - 14}L${w} ${h / 2}L${w - 14} ${h}H14L0 ${h / 2}Z` };
    case "cylinder": {
      const r = Math.min(12, h / 5);
      return {
        outline: `M0 ${r}A${w / 2} ${r} 0 0 1 ${w} ${r}V${h - r}A${w / 2} ${r} 0 0 1 0 ${h - r}Z`,
        detail: `M0 ${r}A${w / 2} ${r} 0 0 0 ${w} ${r}`,
      };
    }
    case "queue": {
      const r = Math.min(12, w / 6);
      return {
        outline: `M${r} 0H${w - r}A${r} ${h / 2} 0 0 1 ${w - r} ${h}H${r}A${r} ${h / 2} 0 0 1 ${r} 0Z`,
        detail: `M${w - r} 0A${r} ${h / 2} 0 0 0 ${w - r} ${h}`,
      };
    }
    case "person": {
      // Cabeça sobre o corpo, em um único contorno.
      const r = Math.min(16, h / 5);
      const top = r * 1.6;
      const c = w / 2;
      return {
        outline: `M0 ${top + 14}A14 14 0 0 1 14 ${top}H${c - r * 0.8}A${r} ${r} 0 1 1 ${c + r * 0.8} ${top}H${w - 14}A14 14 0 0 1 ${w} ${top + 14}V${h}H0Z`,
      };
    }
    default:
      return { outline: rounded(w, h, 4) };
  }
}

/** Área do texto dentro da forma. @param {Shape} shape @param {number} w @param {number} h @returns {Rect} */
export function textArea(shape, w, h) {
  if (shape === "diamond") return { x: w * 0.2, y: h * 0.2, width: w * 0.6, height: h * 0.6 };
  if (shape === "window") return { x: 10, y: 16, width: w - 20, height: h - 20 };
  if (shape === "server") return { x: 20, y: 6, width: w - 28, height: h - 12 };
  if (shape === "slanted" || shape === "hexagon") return { x: 20, y: 6, width: w - 40, height: h - 12 };
  if (shape === "cylinder") return { x: 10, y: Math.min(24, h * 0.4), width: w - 20, height: h - Math.min(24, h * 0.4) - 8 };
  if (shape === "queue") return { x: 14, y: 6, width: w - 44, height: h - 12 };
  if (shape === "person") return { x: 10, y: Math.min(32, h * 0.36), width: w - 20, height: h - Math.min(32, h * 0.36) - 4 };
  if (shape === "group") return { x: 12, y: 6, width: w - 24, height: 28 };
  return { x: 10, y: 6, width: w - 20, height: h - 12 };
}

/** @param {number} w @param {number} h @param {number} radius */
function rounded(w, h, radius) {
  const r = Math.min(radius, w / 2, h / 2);
  return `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
}

/**
 * Rota de uma conexão entre dois retângulos. Escolhe os lados pela posição.
 * @param {Rect} source
 * @param {Rect} target
 * @param {{ offset?: number, sideways?: boolean, curved?: boolean }} [options]
 *   `offset` separa conexões paralelas; `sideways` permite sair pelos lados
 *   quando o destino está abaixo, como nas saídas de uma decisão.
 * @returns {Route}
 */
export function routeEdge(source, target, { offset = 0, sideways = false, curved = false } = {}) {
  const s = centerOf(source);
  const t = centerOf(target);
  const gapX = Math.max(target.x - source.x - source.width, source.x - target.x - target.width);
  const gapY = Math.max(target.y - source.y - source.height, source.y - target.y - target.height);
  const right = t.x >= s.x;
  const below = t.y >= s.y;
  const sideX = right ? source.x + source.width : source.x;

  if (curved) return curve(source, target, right);
  if (sideways && below && gapY > 0 && (right ? t.x > sideX + 8 : t.x < sideX - 8)) {
    return route([{ x: sideX, y: s.y + offset }, { x: t.x + offset, y: s.y + offset }, { x: t.x + offset, y: target.y }]);
  }
  const rising = !below && Math.abs(t.x - s.x) < (source.width + target.width) / 2;
  if (rising || (gapX <= 0 && gapY <= 0)) {
    // Volta para cima ou sobreposição: contorna pela direita.
    const x = Math.max(source.x + source.width, target.x + target.width) + DETOUR + Math.abs(offset);
    return route([
      { x: source.x + source.width, y: s.y },
      { x, y: s.y },
      { x, y: t.y },
      { x: target.x + target.width, y: t.y },
    ]);
  }
  if (gapY >= gapX || gapX <= 0) {
    const from = { x: s.x + offset, y: below ? source.y + source.height : source.y };
    const to = { x: t.x + offset, y: below ? target.y : target.y + target.height };
    const middle = (from.y + to.y) / 2 + offset;
    return route([from, { x: from.x, y: middle }, { x: to.x, y: middle }, to]);
  }
  const from = { x: sideX, y: s.y + offset };
  const to = { x: right ? target.x : target.x + target.width, y: t.y + offset };
  const middle = (from.x + to.x) / 2 + offset;
  return route([from, { x: middle, y: from.y }, { x: middle, y: to.y }, to]);
}

/** @param {Rect} source @param {Rect} target @param {boolean} right @returns {Route} */
function curve(source, target, right) {
  const from = { x: right ? source.x + source.width : source.x, y: source.y + source.height / 2 };
  const to = { x: right ? target.x : target.x + target.width, y: target.y + target.height / 2 };
  const bend = Math.max(24, Math.abs(to.x - from.x) / 2) * (right ? 1 : -1);
  return {
    path: `M${from.x} ${from.y}C${from.x + bend} ${from.y} ${to.x - bend} ${to.y} ${to.x} ${to.y}`,
    label: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 },
  };
}

/** Linha em ângulos retos com cantos suaves; o rótulo fica no maior trecho. @param {Point[]} raw @returns {Route} */
function route(raw) {
  const points = simplify(raw);
  let path = `M${points[0].x} ${points[0].y}`;
  let longest = 0;
  let label = points[0];
  for (let i = 1; i < points.length; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]];
    const length = distance(a, b);
    if (length > longest) {
      longest = length;
      label = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
    if (!c) path += `L${b.x} ${b.y}`;
    else {
      const radius = Math.min(CORNER, length / 2, distance(b, c) / 2);
      const before = toward(b, a, radius);
      const after = toward(b, c, radius);
      path += `L${before.x} ${before.y}Q${b.x} ${b.y} ${after.x} ${after.y}`;
    }
  }
  return { path, label };
}

/** Remove pontos repetidos e no meio de uma reta. @param {Point[]} points */
function simplify(points) {
  const distinct = points.filter((point, i) => i === 0 || distance(point, points[i - 1]) > 0.5);
  return distinct.filter((point, i) => {
    const [a, b] = [distinct[i - 1], distinct[i + 1]];
    return !a || !b || !((a.x === point.x && b.x === point.x) || (a.y === point.y && b.y === point.y));
  });
}

/** @param {Point} a @param {Point} b */
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** @param {Point} from @param {Point} to @param {number} length @returns {Point} */
function toward(from, to, length) {
  const total = distance(from, to) || 1;
  return { x: from.x + ((to.x - from.x) * length) / total, y: from.y + ((to.y - from.y) * length) / total };
}

/**
 * Afastamento de cada conexão entre os mesmos dois nós, para não se sobreporem.
 * @param {Diagram} diagram @returns {Map<string, number>}
 */
export function parallelOffsets(diagram) {
  /** @type {Map<string, string[]>} */
  const pairs = new Map();
  for (const { id, source, target } of diagram.edges) {
    const key = source < target ? `${source} ${target}` : `${target} ${source}`;
    pairs.set(key, [...(pairs.get(key) ?? []), id]);
  }
  const offsets = new Map();
  for (const ids of pairs.values()) ids.forEach((id, i) => offsets.set(id, (i - (ids.length - 1) / 2) * 24));
  return offsets;
}

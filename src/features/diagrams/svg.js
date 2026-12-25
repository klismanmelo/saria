import {
  absoluteRects,
  boundsOf,
  depths,
  parallelOffsets,
  routeEdge,
  shapePath,
  textArea,
} from "#src/domain/diagrams/geometry.js";
import { messageRoute, sequenceLayout } from "#src/domain/diagrams/sequence.js";
import { TYPES, kindOf } from "#src/domain/diagrams/types.js";
import { t } from "#src/messages/pt-br.js";

/** @typedef {import("#src/domain/diagrams/schema.js").Diagram} Diagram */
/** @typedef {import("#src/domain/diagrams/schema.js").DiagramNode} DiagramNode */
/** @typedef {import("#src/domain/diagrams/schema.js").Rect} Rect */
/** @typedef {import("#src/domain/diagrams/geometry.js").Route} Route */
/** @typedef {(text: string, font: { size: number, weight: number }) => number} Measure */

const MARGIN = 32;
const LABEL = { size: 15, weight: 500 };
const SMALL = { size: 13, weight: 400 };
const COLORS = { paper: "#ffffff", fill: "#f7fafb", group: "#eef3f5", stroke: "#4d6472", ink: "#13202b", soft: "#465966" };

/** Texto sob o rótulo: a tecnologia informada ou o nome do elemento. @param {Diagram["type"]} type @param {DiagramNode} node */
export const captionOf = (type, node) =>
  kindOf(type, node.kind)?.caption ? String(node.props.technology || t.diagram.kinds[node.kind]) : "";

/**
 * Posição de tudo o que se desenha. O canvas e a exportação partem daqui.
 * @param {Diagram} diagram
 */
export function sceneOf(diagram) {
  /** @type {Map<string, Route>} */
  const routes = new Map();
  if (TYPES[diagram.type].ordered) {
    const layout = sequenceLayout(diagram);
    for (const row of layout.rows) routes.set(row.id, messageRoute(row));
    return { rects: layout.columns, routes, height: layout.height };
  }
  const rects = absoluteRects(diagram);
  const offsets = parallelOffsets(diagram);
  const kinds = new Map(diagram.nodes.map((node) => [node.id, node.kind]));
  for (const { id, source, target } of diagram.edges) {
    const [from, to] = [rects.get(source), rects.get(target)];
    if (!from || !to) continue;
    const sideways = kindOf(diagram.type, kinds.get(source) ?? "")?.shape === "diamond";
    routes.set(id, routeEdge(from, to, { offset: offsets.get(id), sideways, curved: TYPES[diagram.type].tree }));
  }
  return { rects, routes, height: null };
}

/** @param {string} text */
const escape = (text) =>
  text
    // Caracteres de controle não são aceitos em XML.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/**
 * Quebra o texto para caber na largura. Palavras longas são partidas e o que
 * passa do limite de linhas termina em reticências.
 * @param {string} text @param {number} width @param {number} maxLines @param {(text: string) => number} measure
 */
export function wrapText(text, width, maxLines, measure) {
  /** @type {string[]} */
  const lines = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const joined = line ? `${line} ${word}` : word;
      if (measure(joined) <= width) {
        line = joined;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      for (const char of word) {
        if (line && measure(line + char) > width) {
          lines.push(line);
          line = "";
        }
        line += char;
      }
    }
    lines.push(line);
  }
  if (lines.length <= maxLines) return lines;
  let last = lines[maxLines - 1];
  while (last && measure(`${last}…`) > width) last = last.slice(0, -1);
  return [...lines.slice(0, maxLines - 1), `${last}…`];
}

/**
 * Gera o SVG do diagrama inteiro, só com formas e texto, para abrir em
 * qualquer ferramenta de desenho.
 * @param {Diagram} diagram
 * @param {{ title: string, measure: Measure, fontFace?: string }} options
 */
export function renderSvg(diagram, { title, measure, fontFace = "" }) {
  const { rects, routes, height } = sceneOf(diagram);
  const areas = [...rects.values()];
  /** @type {string[]} */
  const parts = [];

  /** @param {string[]} lines @param {number} x @param {number} y centro do bloco @param {typeof LABEL} font @param {string} color @param {string} [anchor] */
  const text = (lines, x, y, font, color, anchor = "middle") => {
    const step = font.size * 1.3;
    const first = y - ((lines.length - 1) * step) / 2 + font.size * 0.35;
    const spans = lines.map((line, i) => `<tspan x="${round(x)}" y="${round(first + i * step)}">${escape(line)}</tspan>`);
    return `<text font-size="${font.size}" font-weight="${font.weight}" fill="${color}" text-anchor="${anchor}">${spans.join("")}</text>`;
  };

  const depth = depths(diagram);
  const isGroup = (/** @type {DiagramNode} */ node) => Boolean(kindOf(diagram.type, node.kind)?.container);
  const groups = diagram.nodes.filter(isGroup).sort((a, b) => (depth.get(a.id) ?? 0) - (depth.get(b.id) ?? 0));

  /** @param {DiagramNode} node */
  const drawNode = (node) => {
    const rect = rects.get(node.id);
    const definition = kindOf(diagram.type, node.kind);
    if (!rect || !definition) return;
    const { x, y, width, height: h } = rect;
    const { outline, detail, dashed } = shapePath(definition.shape, width, h);
    const area = textArea(definition.shape, width, h);
    const caption = captionOf(diagram.type, node);
    const lineHeight = LABEL.size * 1.3;
    const captionHeight = caption ? SMALL.size * 1.3 : 0;
    const room = Math.max(1, Math.floor((area.height - captionHeight) / lineHeight));
    const lines = node.label ? wrapText(node.label, area.width, room, (value) => measure(value, LABEL)) : [];
    const weight = definition.outgoing === false ? 3 : 1.5;
    const shape =
      `<path d="${outline}" fill="${isGroup(node) ? COLORS.group : COLORS.fill}" stroke="${COLORS.stroke}" stroke-width="${weight}"${dashed ? ' stroke-dasharray="6 4"' : ""}/>` +
      (detail ? `<path d="${detail}" fill="none" stroke="${COLORS.stroke}" stroke-width="1.5"/>` : "");
    const center = { x: area.x + area.width / 2, y: area.y + area.height / 2 };
    let labels;
    if (isGroup(node)) labels = text(lines.slice(0, 1), area.x, center.y, LABEL, COLORS.ink, "start");
    else {
      const top = center.y - (lines.length * lineHeight + captionHeight) / 2;
      labels = text(lines, center.x, top + (lines.length * lineHeight) / 2, LABEL, COLORS.ink);
      if (caption) {
        const [line] = wrapText(caption, area.width, 1, (value) => measure(value, SMALL));
        labels += text([line], center.x, top + lines.length * lineHeight + captionHeight / 2, SMALL, COLORS.soft);
      }
    }
    parts.push(`<g transform="translate(${round(x)} ${round(y)})">${shape}${labels}</g>`);
  };

  groups.forEach(drawNode);
  if (height !== null) {
    for (const { x, y, width, height: h } of rects.values()) {
      const center = round(x + width / 2);
      parts.push(`<path d="M${center} ${y + h}V${height}" stroke="${COLORS.stroke}" stroke-dasharray="4 4"/>`);
      areas.push({ x, y, width, height: height - y });
    }
  }
  /** @type {string[]} */
  const edgeLabels = [];
  for (const edge of diagram.edges) {
    const route = routes.get(edge.id);
    if (!route) continue;
    const message = edge.props.message;
    const marker = TYPES[diagram.type].tree ? "" : ` marker-end="url(#${message === "async" || message === "reply" ? "open" : "arrow"})"`;
    parts.push(`<path d="${route.path}" fill="none" stroke="${COLORS.stroke}" stroke-width="1.5"${message === "reply" ? ' stroke-dasharray="6 4"' : ""}${marker}/>`);
    areas.push(...pathPoints(route.path));
    if (!edge.label) continue;
    const lines = wrapText(edge.label, 180, 3, (value) => measure(value, SMALL));
    const width = Math.max(...lines.map((line) => measure(line, SMALL))) + 10;
    const h = lines.length * SMALL.size * 1.3 + 4;
    const self = height !== null && edge.source === edge.target;
    const box = { x: self ? route.label.x : route.label.x - width / 2, y: height !== null && !self ? route.label.y - h : route.label.y - h / 2, width, height: h };
    areas.push(box);
    edgeLabels.push(
      `<rect x="${round(box.x)}" y="${round(box.y)}" width="${round(width)}" height="${round(h)}" fill="${COLORS.paper}"/>` +
        text(lines, box.x + width / 2, box.y + h / 2, SMALL, COLORS.ink),
    );
  }
  diagram.nodes.filter((node) => !isGroup(node)).forEach(drawNode);
  parts.push(...edgeLabels);

  const bounds = boundsOf(areas) ?? { x: 0, y: 0, width: 1, height: 1 };
  const size = { width: Math.ceil(bounds.width + MARGIN * 2), height: Math.ceil(bounds.height + MARGIN * 2) };
  const markers =
    `<marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 1L9 5L0 9Z" fill="${COLORS.stroke}"/></marker>` +
    `<marker id="open" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M1 1L9 5L1 9" fill="none" stroke="${COLORS.stroke}" stroke-width="1.5"/></marker>`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}" viewBox="${round(bounds.x - MARGIN)} ${round(bounds.y - MARGIN)} ${size.width} ${size.height}" font-family="'Archivo Variable', Archivo, Arial, sans-serif">` +
    `<title>${escape(title)}</title><defs>${fontFace ? `<style>${fontFace}</style>` : ""}${markers}</defs>` +
    `<rect x="${round(bounds.x - MARGIN)}" y="${round(bounds.y - MARGIN)}" width="100%" height="100%" fill="${COLORS.paper}"/>` +
    `${parts.join("")}</svg>`;
  return { svg, ...size };
}

/** @param {number} value */
const round = (value) => Math.round(value * 100) / 100;

/** Pontos de um caminho, para a área exportada incluir as conexões. @param {string} path @returns {Rect[]} */
function pathPoints(path) {
  const points = [];
  let [x, y] = [0, 0];
  for (const [, command, args] of path.matchAll(/([MLHVQC])([^MLHVQC]*)/g)) {
    const values = args.trim().split(/[\s,]+/).map(Number);
    if (command === "H") x = values[0];
    else if (command === "V") y = values[0];
    else [x, y] = values.slice(-2);
    points.push({ x, y, width: 0, height: 0 });
  }
  return points;
}

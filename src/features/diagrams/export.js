import { renderSvg } from "./svg.js";

/** Exportação no navegador: mede o texto com a fonte real e a embute no arquivo. */

/** @typedef {import("#src/domain/diagrams/schema.js").Diagram} Diagram */

const FAMILY = "Archivo Variable";
/** Limites que os navegadores atuais aceitam em um canvas. */
const MAX_SIDE = 16_000;
const MAX_AREA = 100_000_000;

/** @returns {import("./svg.js").Measure} */
function measurer() {
  const context = document.createElement("canvas").getContext("2d");
  return (text, { size, weight }) => {
    if (!context) return text.length * size * 0.55;
    context.font = `${weight} ${size}px "${FAMILY}", Arial, sans-serif`;
    return context.measureText(text).width;
  };
}

/** Endereço da fonte latina que a página já carregou. */
function fontUrl() {
  for (const sheet of document.styleSheets) {
    let rules;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // Folha de outra origem, por exemplo de uma extensão.
    }
    for (const rule of rules) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const range = rule.style.getPropertyValue("unicode-range").toUpperCase();
      const url = rule.style.getPropertyValue("src").match(/url\(["']?([^"')]+)/)?.[1];
      if (url && rule.style.getPropertyValue("font-family").includes(FAMILY) && /U\+0*20-0*7E|U\+0+-0*FF/.test(range)) {
        return new URL(url, sheet.href ?? location.href);
      }
    }
  }
  return null;
}

/** Sem a fonte embutida, o arquivo ainda abre com uma fonte parecida. */
async function fontFace() {
  const url = fontUrl();
  const response = url && (await fetch(url).catch(() => null));
  if (!response?.ok) return "";
  const data = await toDataUrl(new Blob([await response.arrayBuffer()], { type: "font/woff2" }));
  return `@font-face{font-family:"${FAMILY}";font-weight:100 900;src:url(${data}) format("woff2")}`;
}

/** @param {Blob} blob @returns {Promise<string>} */
const toDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** @param {Diagram} diagram @param {string} title */
export async function toSvg(diagram, title) {
  await document.fonts.ready;
  return renderSvg(diagram, { title, measure: measurer(), fontFace: await fontFace() });
}

/** @param {string} svg */
export const svgDataUrl = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** Desenha em escala 2, ou menor se o diagrama passar do limite do navegador. @param {Awaited<ReturnType<typeof toSvg>>} drawing @returns {Promise<Blob>} */
async function toPng({ svg, width, height }) {
  const scale = Math.min(2, MAX_SIDE / width, MAX_SIDE / height, Math.sqrt(MAX_AREA / (width * height)));
  const image = new Image();
  image.src = svgDataUrl(svg);
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(width * scale);
  canvas.height = Math.floor(height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas indisponível");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Imagem vazia"))), "image/png"),
  );
}

/** @param {string} name */
const fileName = (name) =>
  name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "diagrama";

/** @param {Diagram} diagram @param {string} name @param {"svg" | "png"} format */
export async function downloadDiagram(diagram, name, format) {
  const drawing = await toSvg(diagram, name);
  const blob = format === "svg" ? new Blob([drawing.svg], { type: "image/svg+xml" }) : await toPng(drawing);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${fileName(name)}.${format}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

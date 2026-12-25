/** @typedef {{ page: number | null, section: string | null, text: string }} Passage */

const TARGET = 1200;
const MAX = 1800;

/**
 * Divide o texto em trechos que cabem em uma citação. Um trecho nunca mistura
 * páginas nem seções, e a ordem preserva o texto inteiro.
 * @param {import("./document.js").DocumentType} type
 * @param {string[]} pages uma entrada por página; texto simples tem só uma
 * @returns {Passage[]}
 */
export function splitDocument(type, pages) {
  if (type === "MARKDOWN") {
    return sectionsOf(clean(pages.join("\n"))).flatMap(({ section, text }) => pack(text).map((part) => ({ page: null, section, text: part })));
  }
  return pages.flatMap((text, i) => pack(clean(text)).map((part) => ({ page: type === "PDF" ? i + 1 : null, section: null, text: part })));
}

/** @param {string} text */
const clean = (text) =>
  text
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    // O PostgreSQL recusa o caractere nulo, e os outros controles não são texto.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufeff]/g, "")
    .replace(/[ \t]+$/gm, "");

/** Uma seção por título, com o caminho até ela. @param {string} text */
function sectionsOf(text) {
  /** @type {{ section: string | null, text: string }[]} */
  const sections = [{ section: null, text: "" }];
  /** @type {string[]} */
  const path = [];
  let fence = "";
  for (const line of text.split("\n")) {
    const mark = line.match(/^ {0,3}(```+|~~~+)/)?.[1];
    if (mark && !fence) fence = mark;
    else if (mark && mark.startsWith(fence)) fence = "";
    const heading = fence ? null : line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*#*$/);
    if (heading) {
      path.length = Math.min(path.length, heading[1].length - 1);
      path.push(heading[2].slice(0, 120));
      sections.push({ section: path.join(" › "), text: "" });
    }
    /** @type {{ text: string }} */ (sections.at(-1)).text += `${line}\n`;
  }
  return sections;
}

/** Junta parágrafos até o tamanho desejado. @param {string} text @returns {string[]} */
function pack(text) {
  /** @type {string[]} */
  const parts = [];
  let current = "";
  for (const block of text.split(/\n{2,}/).flatMap(breakLong)) {
    if (!block.trim()) continue;
    if (current && current.length + block.length > TARGET) {
      parts.push(current);
      current = "";
    }
    current += current ? `\n\n${block}` : block;
  }
  if (current) parts.push(current);
  return parts.map((part) => part.replace(/^\n+|\s+$/g, ""));
}

/** Parte um parágrafo longo no fim de uma linha, frase ou palavra. @param {string} block */
function breakLong(block) {
  /** @type {string[]} */
  const parts = [];
  let rest = block;
  while (rest.length > MAX) {
    const window = rest.slice(0, TARGET);
    const end = [window.lastIndexOf("\n"), window.lastIndexOf(". ") + 1, window.lastIndexOf(" ")].find((at) => at > TARGET / 2);
    // Sem onde partir, corta no tamanho, mas nunca no meio de um par substituto.
    const cut = end ?? (/[\ud800-\udbff]/.test(window.at(-1) ?? "") ? TARGET - 1 : TARGET);
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^[ \n]/, "");
  }
  return [...parts, rest];
}

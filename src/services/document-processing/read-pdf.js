/**
 * Lê o texto de um PDF em um processo separado, aberto por `extract.js`. O PDF
 * vem de fora: se travar ou esgotar a memória, só este processo cai.
 */
import { getDocumentProxy } from "unpdf";

/** @param {object} result */
const finish = (result) => process.stdout.write(JSON.stringify(result), () => process.exit(0));

/**
 * Desfaz a quebra de linha que só existe porque a página acabou. Linhas curtas,
 * como as de tabelas e listas, ficam como estão.
 * @param {string} text
 */
function joinLines(text) {
  const lines = text.split("\n");
  const full = Math.max(...lines.map((line) => line.length)) * 0.75;
  let joined = "";
  lines.forEach((line, i) => {
    const next = lines[i + 1];
    if (/\p{L}-$/u.test(line) && /^\p{Ll}/u.test(next ?? "")) joined += line.slice(0, -1);
    else joined += line + (next === undefined ? "" : next && line.length >= full && line.length > 40 ? " " : "\n");
  });
  return joined;
}

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
try {
  const pdf = await getDocumentProxy(new Uint8Array(Buffer.concat(chunks)), { verbosity: 0 });
  const pages = [];
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const page = await pdf.getPage(number);
    const { items } = await page.getTextContent();
    let text = "";
    /** Linha de base e altura do último texto, para achar os parágrafos. @type {{ y: number, height: number } | null} */
    let line = null;
    for (const item of items) {
      if (!("str" in item)) continue;
      const y = item.transform[5];
      if (item.str.trim()) {
        /** @type {number} */
        const height = item.height || line?.height || 0;
        if (line && text.endsWith("\n") && Math.abs(line.y - y) > Math.max(height, line.height) * 1.8) text += "\n";
        line = { y, height };
      }
      text += item.str;
      if (item.hasEOL) text += "\n";
    }
    pages.push(joinLines(text));
    page.cleanup();
  }
  finish({ pages });
} catch (error) {
  finish({ failure: error instanceof Error && error.name === "PasswordException" ? "PROTECTED" : "UNREADABLE" });
}

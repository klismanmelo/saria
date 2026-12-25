/**
 * Um PDF pequeno, com uma lista de linhas por página. Página sem linhas não tem
 * texto, como em um PDF digitalizado.
 * @param {string[][]} pages
 */
export function makePdf(pages) {
  /** @param {string} line */
  const literal = (line) => `(${line.replace(/[\\()]/g, "\\$&")}) Tj T*`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    ...pages.flatMap((lines, i) => {
      const content = lines.length ? `BT /F1 11 Tf 14 TL 50 780 Td ${lines.map(literal).join("\n")} ET` : "";
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`,
        `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
      ];
    }),
  ];
  let file = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const at = file.length;
    file += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return at;
  });
  const start = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}`;
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  // Os acentos do português têm o mesmo código em Latin-1 e na codificação da fonte.
  return Buffer.from(file, "latin1");
}

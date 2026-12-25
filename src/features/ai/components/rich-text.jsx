/**
 * O pouco de formatação que a IA usa: parágrafos, listas, negrito e código. O
 * texto vira elementos do React, nunca HTML.
 */
export function RichText({ children }) {
  /** @type {{ list: "ul" | "ol" | null, lines: string[] }[]} */
  const blocks = [];
  for (const paragraph of children.split(/\n{2,}/)) {
    let open = false;
    for (const line of paragraph.split("\n")) {
      if (!line.trim()) continue;
      const item = line.match(/^\s*(?:([-*•])|\d+[.)])\s+(.*)$/);
      const list = item ? (item[1] ? "ul" : "ol") : null;
      const content = item ? item[2] : line.replace(/^#+\s+/, "");
      const last = blocks.at(-1);
      // Itens separados por linha em branco continuam a mesma lista.
      if (last && last.list === list && (open || list)) last.lines.push(content);
      else blocks.push({ list, lines: [content] });
      open = true;
    }
  }
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 break-words">
      {blocks.map(({ list: List, lines }, i) =>
        List ? (
          <List key={i} className={List === "ul" ? "grid list-disc gap-1 pl-5" : "grid list-decimal gap-1 pl-5"}>
            {lines.map((line, j) => <li key={j}><Inline text={line} /></li>)}
          </List>
        ) : (
          <p key={i} className="whitespace-pre-line"><Inline text={lines.join("\n")} /></p>
        ),
      )}
    </div>
  );
}

function Inline({ text }) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part, i) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>;
    if (/^`[^`]+`$/.test(part)) return <code key={i} className="rounded-control bg-raised px-1 font-sans">{part.slice(1, -1)}</code>;
    return part;
  });
}

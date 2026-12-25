import { Fragment } from "react";

/**
 * O pouco de formatação que a IA usa: parágrafos, listas, negrito, código e
 * citações, que `cite` transforma em links. O texto vira elementos do React, nunca HTML.
 * @param {{ children: string, cite: (ref: string) => import("react").ReactNode }} props
 */
export function RichText({ children, cite }) {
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
            {lines.map((line, j) => <li key={j}><Inline text={line} cite={cite} /></li>)}
          </List>
        ) : (
          <p key={i} className="whitespace-pre-line"><Inline text={lines.join("\n")} cite={cite} /></p>
        ),
      )}
    </div>
  );
}

function Inline({ text, cite }) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[\[[0-9a-f]{8}-\d{1,5}\]\])/).map((part, i) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={i} className="font-semibold"><Inline text={part.slice(2, -2)} cite={cite} /></strong>;
    if (/^`[^`]+`$/.test(part)) return <code key={i} className="rounded-control bg-raised px-1 font-sans">{part.slice(1, -1)}</code>;
    if (part.startsWith("[[") && part.endsWith("]]")) return <Fragment key={i}>{cite(part.slice(2, -2))}</Fragment>;
    return part;
  });
}

import Link from "next/link";
import { TypeIcon } from "./type-icon.jsx";
import { DateTime } from "#src/components/ui/date-time.jsx";
import { t } from "#src/messages/pt-br.js";

const text = t.proposal;

/** Propostas que chegaram pelo Claude de alguém. Some quando não há nada a decidir. */
export function ProposalList({ projectId, proposals }) {
  if (proposals.length === 0) return null;
  return (
    <section aria-labelledby="propostas">
      <h2 id="propostas" className="text-heading">{text.fromClaude}</h2>
      <p className="mt-1 text-ink-soft">{text.fromClaudeHint}</p>
      <ul className="mt-3 border-t border-line">
        {proposals.map(({ id, name, type, summary, diagramId, createdAt, author }) => (
          <li key={id} className="relative flex items-start gap-3 border-b border-line py-2.5 pr-1 pl-2 hover:bg-panel">
            <TypeIcon type={type} className="mt-0.5 text-ink-soft" />
            <div className="min-w-0 flex-1">
              <Link
                href={diagramId ? `/projetos/${projectId}/diagramas/${diagramId}?proposta=${id}` : `/projetos/${projectId}/propostas/${id}`}
                className="block truncate font-medium after:absolute after:inset-0"
              >
                {name}
              </Link>
              <p className="break-words">{summary}</p>
              <p className="text-sm text-ink-soft">
                {diagramId ? text.change : text.newDiagram}. {text.sentBy(author?.name ?? t.project.someone)}, <DateTime value={createdAt} time />
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

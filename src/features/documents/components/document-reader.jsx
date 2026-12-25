import { Download } from "lucide-react";
import Link from "next/link";
import { RefreshWhile } from "./refresh-while.jsx";
import { Button } from "#src/components/ui/button.jsx";
import { DateTime } from "#src/components/ui/date-time.jsx";
import { Notice } from "#src/components/ui/notice.jsx";
import { cn } from "#src/lib/cn.js";
import { t } from "#src/messages/pt-br.js";

const text = t.document;

/** O texto que a IA lê, com o trecho citado em destaque. */
export function DocumentReader({ project, document, cited }) {
  const { id, name, description, type, status, failure, author, createdAt, passages } = document;
  return (
    <article className="max-w-3xl">
      <RefreshWhile active={status === "PROCESSING"} />
      <Link href={`/projetos/${project.id}`} className="text-ink-soft underline underline-offset-4 hover:text-ink">{project.name}</Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <h1 className="min-w-0 text-title break-words">{name}</h1>
        <Button asChild variant="secondary">
          <a href={`/api/projects/${project.id}/documents/${id}/file`} download><Download aria-hidden className="size-4" />{text.download}</a>
        </Button>
      </div>
      {description && <p className="mt-3 break-words whitespace-pre-line">{description}</p>}
      <p className="mt-2 text-sm text-ink-soft">
        {text.types[type]}. {text.sentBy(author?.name ?? t.project.someone)}, <DateTime value={createdAt} time />
      </p>
      {status === "PROCESSING" && <Notice className="mt-8">{text.processing}…</Notice>}
      {status === "FAILED" && <Notice tone="error" className="mt-8">{text.failures[failure]}</Notice>}
      <div className="mt-8 grid grid-cols-[minmax(0,1fr)]">
        {passages.map(({ position, page, text: content }, i) => (
          <div key={position} id={`trecho-${position}`} className="scroll-mt-6">
            {page !== null && page !== passages[i - 1]?.page && (
              <h2 className={cn("mb-3 border-b border-line pb-1 text-sm font-semibold text-ink-soft", i > 0 && "mt-6")}>{text.page(page)}</h2>
            )}
            <div className={cn("-mx-3 border-l-4 border-transparent px-3 py-2", position === cited && "border-accent bg-raised")}>
              {position === cited && <p className="mb-1 text-sm font-semibold text-accent-ink">{text.cited}</p>}
              <p className="break-words whitespace-pre-wrap">{content}</p>
            </div>
          </div>
        ))}
      </div>
    </article>
  );
}

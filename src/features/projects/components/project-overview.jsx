import { Settings } from "lucide-react";
import Link from "next/link";
import { TitleBlock } from "./title-block.jsx";
import { Button } from "#src/components/ui/button.jsx";
import { DateTime } from "#src/components/ui/date-time.jsx";
import { can } from "#src/domain/projects/permissions.js";
import { t } from "#src/messages/pt-br.js";

export function ProjectOverview({ project, activity, children }) {
  const editable = can(project.role, "project.update");
  const settingsHref = `/projetos/${project.id}/configuracoes`;
  return (
    <div className="@container">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="min-w-0 text-title break-words">{project.name}</h1>
        {editable && (
          <Button asChild variant="secondary">
            <Link href={settingsHref}><Settings aria-hidden className="size-4" />{t.project.settings}</Link>
          </Button>
        )}
      </div>
      <div className="mt-8 grid items-start gap-10 @4xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="grid min-w-0 max-w-3xl gap-10">
          <section>
            <h2 className="text-heading">{t.project.description}</h2>
            <p className="mt-2 break-words whitespace-pre-line">
              {project.description || <span className="text-ink-soft">{t.project.noDescription}</span>}
            </p>
            {!project.description && editable && (
              <Link href={settingsHref} className="mt-2 inline-block font-medium text-accent-ink underline underline-offset-4">
                {t.project.addDescription}
              </Link>
            )}
          </section>
          {children}
          <section>
            <h2 className="text-heading">{t.project.activity}</h2>
            <ol className="mt-3 border-l border-line">
              {activity.map((event) => (
                <li key={event.id} className="relative pb-4 pl-5 before:absolute before:top-2 before:-left-[4.5px] before:size-2 before:bg-control">
                  <p className="break-words">
                    <strong className="font-semibold">{event.actor?.name ?? t.project.someone}</strong>{" "}
                    {t.project.events[event.type]?.(event.data) ?? event.type}
                  </p>
                  <p className="text-sm text-ink-soft"><DateTime value={event.createdAt} time /></p>
                </li>
              ))}
            </ol>
          </section>
        </div>
        <TitleBlock project={project} />
      </div>
    </div>
  );
}

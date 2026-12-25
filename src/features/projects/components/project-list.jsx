import Link from "next/link";
import { CreateProject } from "./create-project.jsx";
import { DateTime } from "#src/components/ui/date-time.jsx";
import { EmptyState } from "#src/components/ui/empty-state.jsx";
import { cn } from "#src/lib/cn.js";
import { t } from "#src/messages/pt-br.js";

function Filter({ href, current, count, children }) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={cn("border-b-2 py-2", current ? "border-accent font-semibold" : "border-transparent text-ink-soft hover:text-ink")}
    >
      {children} ({count})
    </Link>
  );
}

export function ProjectList({ projects, archived }) {
  const shown = projects.filter((project) => Boolean(project.archivedAt) === archived);
  const archivedCount = projects.filter((project) => project.archivedAt).length;
  const firstTime = projects.length === 0;

  return (
    <div className="max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-title">{t.project.title}</h1>
        {!firstTime && <CreateProject />}
      </div>
      {firstTime ? (
        <EmptyState title={t.project.emptyTitle} action={<CreateProject />}>{t.project.emptyBody}</EmptyState>
      ) : (
        <>
          <nav aria-label={t.project.status} className="mt-6 flex gap-6 border-b border-line">
            <Filter href="/projetos" current={!archived} count={projects.length - archivedCount}>{t.project.active}</Filter>
            <Filter href="/projetos?arquivados=1" current={archived} count={archivedCount}>{t.project.archived}</Filter>
          </nav>
          {shown.length === 0 && archived && (
            <EmptyState title={t.project.emptyArchived}>{t.project.emptyArchivedBody}</EmptyState>
          )}
          <ul className="divide-y divide-line">
            {shown.map((project) => (
              <li key={project.id} className="relative grid gap-x-8 gap-y-1 py-4 hover:bg-panel sm:grid-cols-[1fr_8rem_9rem] sm:px-3">
                <div className="min-w-0">
                  <h2 className="text-heading">
                    <Link href={`/projetos/${project.id}`} className="break-words after:absolute after:inset-0">{project.name}</Link>
                  </h2>
                  <p className="truncate text-ink-soft">{project.description || t.project.noDescription}</p>
                </div>
                <p className="text-sm text-ink-soft sm:self-center">{t.project.roles[project.role]}</p>
                <p className="text-sm text-ink-soft sm:self-center sm:text-right"><DateTime value={project.updatedAt} /></p>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

import { DateTime } from "#src/components/ui/date-time.jsx";
import { t } from "#src/messages/pt-br.js";

/** O carimbo da prancha: identifica o projeto como em um desenho técnico. */
export function TitleBlock({ project }) {
  const cells = [
    [t.project.role, t.project.roles[project.role]],
    [t.project.status, project.archivedAt ? t.project.statusArchived : t.project.statusActive],
    [t.project.createdAt, <DateTime key="c" value={project.createdAt} />],
    [t.project.updatedAt, <DateTime key="u" value={project.updatedAt} time />],
  ];
  return (
    <section aria-label={t.project.details} className="border border-control bg-canvas">
      <dl className="grid grid-cols-2 gap-px bg-control">
        {cells.map(([label, value]) => (
          <div key={label} className="bg-canvas px-3 py-2">
            <dt className="text-sm text-ink-soft">{label}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

import { ProjectList } from "#src/features/projects/components/project-list.jsx";
import { listProjects } from "#src/features/projects/service.js";
import { requireActor } from "#src/lib/session.js";
import { t } from "#src/messages/pt-br.js";

export const metadata = { title: t.project.title };

export default async function Page({ searchParams }) {
  const actor = await requireActor();
  const { arquivados } = await searchParams;
  return <ProjectList projects={await listProjects(actor)} archived={arquivados === "1"} />;
}

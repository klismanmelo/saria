import { notFound } from "next/navigation";
import { can } from "#src/domain/projects/permissions.js";
import { ProjectSettings } from "#src/features/projects/components/project-settings.jsx";
import { getProject } from "#src/features/projects/service.js";
import { orNotFound } from "#src/lib/page.js";
import { requireActor } from "#src/lib/session.js";
import { t } from "#src/messages/pt-br.js";

export const metadata = { title: t.project.settings };

export default async function Page({ params }) {
  const actor = await requireActor();
  const project = await orNotFound(getProject(actor, (await params).id));
  if (!can(project.role, "project.update")) notFound();
  return <ProjectSettings project={{ ...project, updatedAt: project.updatedAt.toISOString() }} />;
}

import { ProjectOverview } from "#src/features/projects/components/project-overview.jsx";
import { getProject, getProjectActivity } from "#src/features/projects/service.js";
import { orNotFound } from "#src/lib/page.js";
import { requireActor } from "#src/lib/session.js";

export async function generateMetadata({ params }) {
  const actor = await requireActor();
  const { name } = await orNotFound(getProject(actor, (await params).id));
  return { title: name };
}

export default async function Page({ params }) {
  const actor = await requireActor();
  const { id } = await params;
  const [project, activity] = await orNotFound(
    Promise.all([getProject(actor, id), getProjectActivity(actor, id)]),
  );
  return <ProjectOverview project={project} activity={activity} />;
}

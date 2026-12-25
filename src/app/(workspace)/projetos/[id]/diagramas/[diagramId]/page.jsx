import { can } from "#src/domain/projects/permissions.js";
import { DiagramEditor } from "#src/features/diagrams/editor/editor.jsx";
import { getDiagramSummary, listDiagrams } from "#src/features/diagrams/service.js";
import { getProject } from "#src/features/projects/service.js";
import { orNotFound } from "#src/lib/page.js";
import { requireActor } from "#src/lib/session.js";

export async function generateMetadata({ params }) {
  const actor = await requireActor();
  const { name } = await orNotFound(getDiagramSummary(actor, await params));
  return { title: name };
}

export default async function Page({ params }) {
  const actor = await requireActor();
  const ref = await params;
  const [project, diagram, diagrams] = await orNotFound(
    Promise.all([getProject(actor, ref.id), getDiagramSummary(actor, ref), listDiagrams(actor, ref.id)]),
  );
  return (
    <DiagramEditor
      key={diagram.id}
      project={{ id: project.id, name: project.name }}
      diagram={{ id: diagram.id, name: diagram.name }}
      diagrams={diagrams.map(({ id, name }) => ({ id, name }))}
      editable={can(project.role, "diagram.edit")}
    />
  );
}

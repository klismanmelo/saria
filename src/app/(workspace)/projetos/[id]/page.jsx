import { can } from "#src/domain/projects/permissions.js";
import { ProjectContext } from "#src/features/context/components/project-context.jsx";
import { listContext } from "#src/features/context/service.js";
import { DiagramList } from "#src/features/diagrams/components/diagram-list.jsx";
import { ProposalList } from "#src/features/diagrams/components/proposal-list.jsx";
import { listDiagrams, listProposals } from "#src/features/diagrams/service.js";
import { DocumentList } from "#src/features/documents/components/document-list.jsx";
import { listDocuments } from "#src/features/documents/service.js";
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
  const [project, activity, diagrams, proposals, documents, context] = await orNotFound(
    Promise.all([
      getProject(actor, id),
      getProjectActivity(actor, id),
      listDiagrams(actor, id),
      listProposals(actor, id),
      listDocuments(actor, id),
      listContext(actor, id),
    ]),
  );
  return (
    <ProjectOverview project={project} activity={activity}>
      <ProposalList projectId={id} proposals={proposals} />
      <DiagramList projectId={id} diagrams={diagrams} editable={can(project.role, "diagram.edit")} />
      <DocumentList projectId={id} documents={documents} editable={can(project.role, "document.manage")} />
      <ProjectContext projectId={id} items={context} editable={can(project.role, "context.manage")} />
    </ProjectOverview>
  );
}

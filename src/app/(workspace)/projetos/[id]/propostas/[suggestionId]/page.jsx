import { redirect } from "next/navigation";
import { can } from "#src/domain/projects/permissions.js";
import { NewDiagramReview } from "#src/features/diagrams/review/new-diagram-review.jsx";
import { getSuggestion } from "#src/features/diagrams/service.js";
import { getProject } from "#src/features/projects/service.js";
import { orNotFound } from "#src/lib/page.js";
import { requireActor } from "#src/lib/session.js";
import { t } from "#src/messages/pt-br.js";

export const metadata = { title: t.proposal.title };

export default async function Page({ params }) {
  const actor = await requireActor();
  const ref = await params;
  const [project, suggestion] = await orNotFound(Promise.all([getProject(actor, ref.id), getSuggestion(actor, ref)]));
  const pending = suggestion.status === "PENDING";
  if (suggestion.diagramId) redirect(`/projetos/${ref.id}/diagramas/${suggestion.diagramId}${pending ? `?proposta=${suggestion.id}` : ""}`);
  if (!pending) redirect(`/projetos/${ref.id}`);
  return <NewDiagramReview projectId={project.id} suggestion={suggestion} reviewer={can(project.role, "suggestion.review")} />;
}

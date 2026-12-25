import { DocumentReader } from "#src/features/documents/components/document-reader.jsx";
import { getDocument } from "#src/features/documents/service.js";
import { getProject } from "#src/features/projects/service.js";
import { orNotFound } from "#src/lib/page.js";
import { requireActor } from "#src/lib/session.js";
import { t } from "#src/messages/pt-br.js";

export const metadata = { title: t.document.title };

export default async function Page({ params, searchParams }) {
  const actor = await requireActor();
  const ref = await params;
  const { trecho } = await searchParams;
  const [project, document] = await orNotFound(Promise.all([getProject(actor, ref.id), getDocument(actor, ref)]));
  return <DocumentReader project={project} document={document} cited={Number(trecho)} />;
}

import { cookies } from "next/headers";
import { listDiagramNames } from "#src/features/diagrams/service.js";
import { listProjects } from "#src/features/projects/service.js";
import { WorkspaceShell } from "#src/features/workspace/components/workspace-shell.jsx";
import { SIDEBAR_COOKIE, THEME_COOKIE } from "#src/lib/preferences.js";
import { requireActor } from "#src/lib/session.js";

export default async function WorkspaceLayout({ children }) {
  const actor = await requireActor();
  const [projects, diagrams, store] = await Promise.all([listProjects(actor), listDiagramNames(actor), cookies()]);
  return (
    <WorkspaceShell
      projects={projects.map(({ id, name, archivedAt }) => ({ id, name, archivedAt }))}
      diagrams={diagrams}
      user={{ name: actor.name, email: actor.email }}
      theme={store.get(THEME_COOKIE)?.value === "light" ? "light" : "dark"}
      initialOpen={store.get(SIDEBAR_COOKIE)?.value !== "closed"}
    >
      {children}
    </WorkspaceShell>
  );
}

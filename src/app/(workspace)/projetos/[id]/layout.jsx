import { cookies } from "next/headers";
import { can } from "#src/domain/projects/permissions.js";
import { ChatFrame } from "#src/features/ai/components/chat-frame.jsx";
import { aiConfigured } from "#src/features/ai/service.js";
import { getProject } from "#src/features/projects/service.js";
import { orNotFound } from "#src/lib/page.js";
import { CHAT_COOKIE } from "#src/lib/preferences.js";
import { requireActor } from "#src/lib/session.js";

export default async function ProjectLayout({ params, children }) {
  const actor = await requireActor();
  const { id } = await params;
  const [project, store] = await Promise.all([orNotFound(getProject(actor, id)), cookies()]);
  const access = !can(project.role, "ai.use") ? "denied" : aiConfigured() ? "ready" : "unconfigured";
  return (
    <ChatFrame key={id} projectId={id} access={access} initialOpen={store.get(CHAT_COOKIE)?.value === "open"}>
      {children}
    </ChatFrame>
  );
}

import { ConnectClaude } from "#src/features/access-keys/components/connect-claude.jsx";
import { listAccessKeys } from "#src/features/access-keys/service.js";
import { env } from "#src/lib/env.js";
import { requireActor } from "#src/lib/session.js";
import { t } from "#src/messages/pt-br.js";

export const metadata = { title: t.claude.title };

export default async function Page() {
  const actor = await requireActor();
  return <ConnectClaude keys={await listAccessKeys(actor)} appUrl={env().APP_URL} />;
}

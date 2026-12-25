import { Skeleton } from "#src/components/ui/skeleton.jsx";
import { t } from "#src/messages/pt-br.js";

export default function Loading() {
  return (
    <div role="status" className="grid max-w-5xl gap-4">
      <span className="sr-only">{t.workspace.loading}</span>
      <Skeleton className="h-9 w-64" />
      <Skeleton className="mt-6 h-16" />
      <Skeleton className="h-16" />
      <Skeleton className="h-16" />
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Review } from "./review.jsx";
import { emptyDiagram } from "#src/domain/diagrams/schema.js";

/** Prévia de um diagrama que ainda não existe. */
export function NewDiagramReview({ projectId, suggestion, reviewer }) {
  const router = useRouter();
  const [before] = useState(() => emptyDiagram(suggestion.type));
  return (
    <div data-full-bleed className="flex h-full flex-col">
      <Review
        projectId={projectId}
        suggestion={suggestion}
        before={before}
        reviewer={reviewer}
        onAccepted={({ diagramId }) => {
          router.replace(`/projetos/${projectId}/diagramas/${diagramId}`);
          router.refresh();
        }}
        onLeave={() => router.replace(`/projetos/${projectId}`)}
      />
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { Review } from "./review.jsx";
import { useToast } from "#src/components/ui/toast.jsx";
import { api } from "#src/lib/api-client.js";
import { errorMessage, t } from "#src/messages/pt-br.js";

/**
 * Abre a proposta sobre o diagrama já gravado. `prepare` termina o salvamento em
 * curso e devolve o diagrama e a revisão que a prévia vai mostrar.
 */
export function SuggestionReview({ projectId, suggestionId, diagramId, reviewer, prepare, onAccepted, onLeave, onConflict }) {
  const toast = useToast();
  const [loaded, setLoaded] = useState(/** @type {{ suggestion: any, diagram: any, revision: number } | null} */ (null));
  const latest = useRef({ prepare, onLeave });
  useEffect(() => {
    latest.current = { prepare, onLeave };
  });

  useEffect(() => {
    let active = true;
    async function load() {
      const [{ suggestion }, current] = await Promise.all([
        api(`/api/projects/${projectId}/suggestions/${suggestionId}`),
        latest.current.prepare(),
      ]);
      if (!active) return;
      if (suggestion.diagramId !== diagramId || suggestion.status !== "PENDING") {
        toast(t.proposal.decided, "error");
        latest.current.onLeave();
      } else setLoaded({ suggestion, ...current });
    }
    load().catch((failure) => {
      if (!active) return;
      toast(errorMessage(failure.code), "error");
      latest.current.onLeave();
    });
    return () => {
      active = false;
    };
  }, [projectId, suggestionId, diagramId, toast]);

  if (!loaded) return <p role="status" className="grid flex-1 place-items-center text-ink-soft">{t.workspace.loading}</p>;
  return (
    <Review
      projectId={projectId}
      suggestion={loaded.suggestion}
      before={loaded.diagram}
      revision={loaded.revision}
      reviewer={reviewer}
      onAccepted={onAccepted}
      onLeave={onLeave}
      onConflict={() => {
        onLeave();
        onConflict();
      }}
    />
  );
}

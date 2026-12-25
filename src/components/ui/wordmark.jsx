import { cn } from "#src/lib/cn.js";
import { t } from "#src/messages/pt-br.js";

/** Dois nós e uma conexão: o menor diagrama possível. */
export const Wordmark = ({ className }) => (
  <span className={cn("inline-flex items-center gap-2 text-lg font-bold [font-stretch:120%]", className)}>
    <svg viewBox="0 0 24 24" aria-hidden className="size-6" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="2" y="3" width="9" height="7" rx="1.5" />
      <path d="M6.5 10v7.5H13" />
      <rect x="13" y="14" width="9" height="7" rx="1.5" className="fill-accent stroke-accent" />
    </svg>
    {t.brand}
  </span>
);

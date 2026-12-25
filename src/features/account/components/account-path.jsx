import { Check } from "lucide-react";
import { cn } from "#src/lib/cn.js";
import { t } from "#src/messages/pt-br.js";

/** O caminho da pessoa, desenhado como um fluxo da própria SArIA. */
export function AccountPath({ step }) {
  return (
    <aside className="sheet hidden place-items-center border-l border-line bg-panel lg:grid">
      <ol aria-label={t.account.pathLabel}>
        {t.account.path.map((label, index) => {
          const done = index < step;
          const current = index === step;
          return (
            <li key={label} aria-current={current ? "step" : undefined} style={{ marginLeft: `${index * 4.5}rem` }}>
              {index > 0 && (
                <svg aria-hidden viewBox="0 0 72 48" className="-ml-10 h-12 w-18 text-control" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M4 0V24H44V42" strokeDasharray={done || current ? undefined : "4 4"} />
                  <path d="M39 37l5 6 5-6" />
                </svg>
              )}
              <div
                className={cn(
                  "flex h-14 w-64 items-center justify-between rounded-control border bg-canvas px-4 font-medium",
                  current ? "border-2 border-accent" : "border-control",
                  !current && !done && "border-dashed text-ink-soft",
                )}
              >
                {label}
                {done && <Check aria-hidden className="size-4 text-created" />}
              </div>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}

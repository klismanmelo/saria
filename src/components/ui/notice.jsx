import { cn } from "#src/lib/cn.js";

const tones = { info: "border-changed", ok: "border-created", error: "border-removed" };

/** Mensagem que fica na página. Erros são anunciados na hora. */
export function Notice({ tone = "info", className, children }) {
  if (!children) return null;
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cn("border-l-4 bg-raised px-3 py-2", tones[tone], className)}>
      {children}
    </div>
  );
}

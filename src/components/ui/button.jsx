import { cva } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import { Slot } from "radix-ui";
import { cn } from "#src/lib/cn.js";
import { t } from "#src/messages/pt-br.js";

const styles = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-control font-semibold whitespace-nowrap transition-colors disabled:opacity-60",
  {
    variants: {
      variant: {
        primary: "bg-accent text-on-accent hover:bg-accent-strong",
        secondary: "border border-control text-ink hover:bg-raised",
        ghost: "text-ink-soft hover:bg-raised hover:text-ink",
        danger: "bg-danger text-on-danger hover:brightness-110",
      },
      size: { default: "h-10 px-4", icon: "size-9" },
    },
    defaultVariants: { variant: "primary", size: "default" },
  },
);

export function Button({ variant, size, asChild, loading = false, className, children, ...props }) {
  const classes = cn(styles({ variant, size }), className);
  if (asChild) return <Slot.Root className={classes} {...props}>{children}</Slot.Root>;
  return (
    <button type="button" className={classes} aria-busy={loading || undefined} {...props} disabled={loading || props.disabled}>
      {loading && <LoaderCircle aria-hidden className="size-4 animate-spin" />}
      {loading ? t.common.working : children}
    </button>
  );
}

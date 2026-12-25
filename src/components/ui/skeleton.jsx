import { cn } from "#src/lib/cn.js";

export const Skeleton = ({ className }) => (
  <div aria-hidden className={cn("animate-pulse rounded-control bg-raised", className)} />
);

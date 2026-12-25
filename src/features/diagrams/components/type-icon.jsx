import { cn } from "#src/lib/cn.js";

/** Um diagrama mínimo de cada tipo. */
const DRAWINGS = {
  flowchart: "M9 1.5H19V6.5H9ZM14 6.5V10M14 10L19 14L14 18L9 14ZM9 14H4V20M19 14H24V20M1.5 20H6.5V22.5H1.5ZM21.5 20H26.5V22.5H21.5Z",
  architecture: "M1.5 3H11.5V10H1.5ZM11.5 6.5H17M17 4.5A4.5 2 0 0 1 26 4.5V10A4.5 2 0 0 1 17 10ZM17 4.5A4.5 2 0 0 0 26 4.5M6.5 10V15M1.5 15H11.5V22H1.5ZM11.5 18.5H17M17 15H26V22H17Z",
  infrastructure: "M1.5 1.5H26.5V22.5H1.5ZM6 6H12V10H6ZM16 6H22V10H16ZM6 14H22V18H6ZM9 10V14M19 10V14",
  mindmap: "M9.5 9H18.5V15H9.5ZM18.5 12C21 12 20 4 22 4M18.5 12C21 12 20 20 22 20M9.5 12C7 12 8 4 6 4M9.5 12C7 12 8 20 6 20M22 4H26.5M22 20H26.5M1.5 4H6M1.5 20H6",
  sequence: "M2 1.5H10V6.5H2ZM18 1.5H26V6.5H18ZM6 6.5V22.5M22 6.5V22.5M6 11H21M18.5 9L21 11L18.5 13M22 18H7M9.5 16L7 18L9.5 20",
};

export const TypeIcon = ({ type, className }) => (
  <svg aria-hidden width={28} height={24} viewBox="0 0 28 24" className={cn("shrink-0 fill-none stroke-current", className)} strokeWidth={1.3} strokeLinejoin="round">
    <path d={DRAWINGS[type]} />
  </svg>
);

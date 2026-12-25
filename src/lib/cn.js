import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/** @param {import("clsx").ClassValue[]} values */
export const cn = (...values) => twMerge(clsx(values));

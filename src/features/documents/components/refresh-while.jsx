"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Relê a página de tempos em tempos enquanto algo está em andamento. */
export function RefreshWhile({ active }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => router.refresh(), 1500);
    return () => clearInterval(timer);
  }, [active, router]);
  return null;
}

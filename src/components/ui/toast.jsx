"use client";

import { X } from "lucide-react";
import { Toast as Primitive } from "radix-ui";
import { createContext, useCallback, useContext, useState } from "react";
import { cn } from "#src/lib/cn.js";
import { t } from "#src/messages/pt-br.js";

const ToastContext = createContext(/** @type {(message: string, tone?: "ok" | "error") => void} */ (() => {}));

export const useToast = () => useContext(ToastContext);

/** @typedef {{ id: string, message: string, tone: "ok" | "error" }} ToastItem */

/** @param {{ children: import("react").ReactNode }} props */
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState(/** @type {ToastItem[]} */ ([]));
  const show = useCallback((/** @type {string} */ message, /** @type {ToastItem["tone"]} */ tone = "ok") => {
    setToasts((current) => [...current.slice(-2), { id: crypto.randomUUID(), message, tone }]);
  }, []);
  /** @param {string} id */
  const dismiss = (id) => setToasts((current) => current.filter((toast) => toast.id !== id));

  return (
    <ToastContext value={show}>
      <Primitive.Provider duration={5000} label="Aviso" swipeDirection="right">
        {children}
        {toasts.map(({ id, message, tone }) => (
          <Primitive.Root
            key={id}
            onOpenChange={(open) => !open && dismiss(id)}
            className={cn(
              "flex items-center justify-between gap-3 rounded-panel border border-line border-l-4 bg-raised py-2 pr-2 pl-4 shadow-float",
              tone === "error" ? "border-l-removed" : "border-l-created",
            )}
          >
            <Primitive.Title>{message}</Primitive.Title>
            <Primitive.Close aria-label={t.common.close} className="rounded-control p-2 text-ink-soft hover:text-ink">
              <X aria-hidden className="size-4" />
            </Primitive.Close>
          </Primitive.Root>
        ))}
        <Primitive.Viewport
          label="Avisos ({hotkey})"
          // Ao centro, para não cobrir o chat nem os botões da revisão.
          className="fixed left-1/2 z-50 grid -translate-x-1/2 max-md:top-16 md:bottom-4 w-[min(22rem,calc(100vw-2rem))] gap-2"
        />
      </Primitive.Provider>
    </ToastContext>
  );
}

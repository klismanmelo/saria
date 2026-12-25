"use client";

import { X } from "lucide-react";
import { Dialog as Primitive } from "radix-ui";
import { Button } from "./button.jsx";
import { t } from "#src/messages/pt-br.js";

export function Dialog({ open, onOpenChange, title, description, children }) {
  return (
    <Primitive.Root open={open} onOpenChange={onOpenChange}>
      <Primitive.Portal>
        <Primitive.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Primitive.Content
          aria-describedby={description ? undefined : ""}
          className="fixed top-[12vh] left-1/2 z-50 max-h-[80vh] w-[min(30rem,calc(100vw-2rem))] -translate-x-1/2 overflow-y-auto rounded-panel border border-line bg-panel p-6 shadow-float"
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <Primitive.Title className="text-heading">{title}</Primitive.Title>
            <Primitive.Close asChild>
              <Button variant="ghost" size="icon" aria-label={t.common.close} className="-mt-1.5 -mr-2">
                <X aria-hidden className="size-4" />
              </Button>
            </Primitive.Close>
          </div>
          {description && (
            <Primitive.Description className="mb-4 text-ink-soft">{description}</Primitive.Description>
          )}
          {children}
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}

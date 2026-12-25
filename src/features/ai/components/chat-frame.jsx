"use client";

import { MessageSquare } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChatPanel } from "./chat-panel.jsx";
import { Button } from "#src/components/ui/button.jsx";
import { Tooltip } from "#src/components/ui/tooltip.jsx";
import { CHAT_COOKIE, savePreference } from "#src/lib/preferences.js";
import { t } from "#src/messages/pt-br.js";

/** Área das páginas de um projeto, com o chat ao lado. Continua aberto ao navegar. */
export function ChatFrame({ projectId, access, initialOpen, children }) {
  const [open, setOpen] = useState(initialOpen);
  const [toolbar, setToolbar] = useState(/** @type {HTMLElement | null} */ (null));
  useEffect(() => setToolbar(document.getElementById("acoes-do-projeto")), []);

  const change = useCallback((next) => {
    setOpen(next);
    savePreference(CHAT_COOKIE, next ? "open" : "closed");
  }, []);
  useEffect(() => {
    function onKeyDown(event) {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== "j") return;
      event.preventDefault();
      change(!open);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, change]);

  return (
    <div data-full-bleed data-chat={open ? "open" : "closed"} className="group/chat relative flex h-full">
      {toolbar && createPortal(
        <Tooltip label={open ? t.chat.close : t.chat.open} shortcut="Ctrl J">
          <Button variant={open ? "ghost" : "secondary"} className="h-9 px-3" aria-expanded={open} onClick={() => change(!open)}>
            <MessageSquare aria-hidden className="size-4" />{t.chat.button}
          </Button>
        </Tooltip>,
        toolbar,
      )}
      <div className="relative min-w-0 flex-1 overflow-y-auto px-5 py-8 sm:px-10 has-[[data-full-bleed]]:overflow-hidden has-[[data-full-bleed]]:p-0">
        {children}
      </div>
      {open && <ChatPanel projectId={projectId} access={access} onClose={() => change(false)} />}
    </div>
  );
}

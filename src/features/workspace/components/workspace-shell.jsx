"use client";

import { Menu as MenuIcon, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import Link from "next/link";
import { Dialog } from "radix-ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { SidebarContent } from "./sidebar-content.jsx";
import { Button } from "#src/components/ui/button.jsx";
import { Tooltip } from "#src/components/ui/tooltip.jsx";
import { Wordmark } from "#src/components/ui/wordmark.jsx";
import { SIDEBAR_COOKIE, savePreference } from "#src/lib/preferences.js";
import { t } from "#src/messages/pt-br.js";

export function WorkspaceShell({ projects, diagrams, user, theme, initialOpen, children }) {
  const [open, setOpen] = useState(initialOpen);
  const [drawer, setDrawer] = useState(false);
  const searchRef = useRef(/** @type {HTMLInputElement | null} */ (null));
  const focusSearch = useRef(false);

  const changeOpen = useCallback((next) => {
    setOpen(next);
    savePreference(SIDEBAR_COOKIE, next ? "open" : "closed");
  }, []);

  useEffect(() => {
    function onKeyDown(event) {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      const key = event.key.toLowerCase();
      const wide = window.matchMedia("(min-width: 48rem)").matches;
      if (key === "b") {
        event.preventDefault();
        if (wide) changeOpen(!open);
        else setDrawer((current) => !current);
      } else if (key === "k") {
        event.preventDefault();
        if (searchRef.current) return searchRef.current.focus();
        focusSearch.current = true;
        if (wide) changeOpen(true);
        else setDrawer(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, changeOpen]);

  // A busca pode ter sido pedida com a barra recolhida: foca assim que ela existir.
  const attachSearch = useCallback((node) => {
    searchRef.current = node;
    if (node && focusSearch.current) {
      focusSearch.current = false;
      node.focus();
    }
  }, []);

  const sidebar = { projects, diagrams, user, theme, searchRef: attachSearch };

  return (
    <div className="flex h-dvh flex-col">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-accent focus:p-3 focus:text-on-accent">
        {t.workspace.skip}
      </a>
      <header className="hide-in-focus flex h-13 shrink-0 items-center gap-2 border-b border-line bg-panel px-3">
        <Tooltip label={open ? t.workspace.closeSidebar : t.workspace.openSidebar} shortcut="Ctrl B">
          <Button
            variant="ghost"
            size="icon"
            className="max-md:hidden"
            aria-label={open ? t.workspace.closeSidebar : t.workspace.openSidebar}
            aria-expanded={open}
            onClick={() => changeOpen(!open)}
          >
            {open ? <PanelLeftClose aria-hidden className="size-5" /> : <PanelLeftOpen aria-hidden className="size-5" />}
          </Button>
        </Tooltip>
        <Button variant="ghost" size="icon" className="md:hidden" aria-label={t.workspace.openMenu} onClick={() => setDrawer(true)}>
          <MenuIcon aria-hidden className="size-5" />
        </Button>
        <Link href="/projetos" className="rounded-control"><Wordmark /></Link>
        {/* Cada área do projeto coloca aqui os próprios botões. */}
        <div id="acoes-do-projeto" className="ml-auto flex items-center gap-2" />
      </header>
      <div className="flex min-h-0 flex-1">
        {open && <div className="hide-in-focus w-64 shrink-0 border-r border-line bg-panel max-md:hidden"><SidebarContent {...sidebar} /></div>}
        <main id="conteudo" tabIndex={-1} className="min-w-0 flex-1 overflow-y-auto px-5 py-8 outline-none sm:px-10 has-[[data-full-bleed]]:overflow-hidden has-[[data-full-bleed]]:p-0">{children}</main>
      </div>
      <Dialog.Root open={drawer} onOpenChange={setDrawer}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60 md:hidden" />
          <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-panel md:hidden">
            <div className="flex h-13 items-center justify-between border-b border-line px-3">
              <Dialog.Title className="text-heading">{t.workspace.navigation}</Dialog.Title>
              <Dialog.Close asChild>
                <Button variant="ghost" size="icon" aria-label={t.workspace.closeMenu}><X aria-hidden className="size-5" /></Button>
              </Dialog.Close>
            </div>
            <div className="min-h-0 flex-1"><SidebarContent {...sidebar} onNavigate={() => setDrawer(false)} /></div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

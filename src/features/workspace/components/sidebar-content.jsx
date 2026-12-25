"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { UserMenu } from "./user-menu.jsx";
import { cn } from "#src/lib/cn.js";
import { t } from "#src/messages/pt-br.js";

const normalize = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const itemClass = "block truncate rounded-control px-2 py-1.5 hover:bg-raised";

export function SidebarContent({ projects, diagrams, user, theme, searchRef, onNavigate }) {
  const [query, setQuery] = useState("");
  const pathname = usePathname();
  const active = projects.filter((project) => !project.archivedAt);
  const shown = active.filter((project) => normalize(project.name).includes(normalize(query.trim())));

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-3">
      <input
        ref={searchRef}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t.workspace.search}
        aria-label={t.workspace.search}
        className="h-9 w-full rounded-control border border-control bg-canvas px-2.5 placeholder:text-ink-soft"
      />
      <nav aria-label={t.workspace.navigation} className="min-h-0 flex-1 overflow-y-auto">
        <Link
          href="/projetos"
          onClick={onNavigate}
          aria-current={pathname === "/projetos" ? "page" : undefined}
          className={cn(itemClass, "mb-2 font-medium", pathname === "/projetos" && "bg-raised")}
        >
          {t.workspace.allProjects}
        </Link>
        <ul className="grid gap-0.5 border-t border-line pt-2">
          {shown.map((project) => {
            const href = `/projetos/${project.id}`;
            const current = pathname.startsWith(href);
            const inside = current ? diagrams.filter((diagram) => diagram.projectId === project.id) : [];
            return (
              <li key={project.id}>
                <Link
                  href={href}
                  onClick={onNavigate}
                  aria-current={pathname === href ? "page" : current ? "true" : undefined}
                  className={cn(itemClass, current && "bg-raised shadow-[inset_3px_0_0_var(--accent)]")}
                >
                  {project.name}
                </Link>
                {inside.length > 0 && (
                  <ul aria-label={t.diagram.title} className="my-1 ml-3 grid gap-0.5 border-l border-line pl-2">
                    {inside.map((diagram) => {
                      const diagramHref = `${href}/diagramas/${diagram.id}`;
                      const open = pathname === diagramHref;
                      return (
                        <li key={diagram.id}>
                          <Link href={diagramHref} onClick={onNavigate} aria-current={open ? "page" : undefined} className={cn(itemClass, "py-1", open ? "font-medium text-accent-ink" : "text-ink-soft hover:text-ink")}>
                            {diagram.name}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
        {active.length > 0 && shown.length === 0 && (
          <p role="status" className="px-2 text-sm text-ink-soft">{t.workspace.noMatch}</p>
        )}
      </nav>
      <div className="border-t border-line pt-2"><UserMenu user={user} initialTheme={theme} /></div>
    </div>
  );
}

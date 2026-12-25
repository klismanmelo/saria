"use client";

import { ChevronsUpDown, KeyRound, LogOut, Moon, Sun } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Menu, MenuItem } from "#src/components/ui/menu.jsx";
import { useToast } from "#src/components/ui/toast.jsx";
import { authClient, authErrorCode } from "#src/lib/auth-client.js";
import { THEME_COOKIE, savePreference } from "#src/lib/preferences.js";
import { errorMessage, t } from "#src/messages/pt-br.js";

export function UserMenu({ user, initialTheme }) {
  const [theme, setTheme] = useState(initialTheme);
  const router = useRouter();
  const toast = useToast();

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    savePreference(THEME_COOKIE, next);
    setTheme(next);
  }
  async function signOut() {
    const { error } = await authClient.signOut();
    if (error) return toast(errorMessage(authErrorCode(error) ?? undefined), "error");
    // Navegação completa: descarta tudo o que estava em memória da sessão anterior.
    window.location.assign("/entrar");
  }

  return (
    <Menu
      align="start"
      side="top"
      trigger={
        <button
          type="button"
          className="flex w-full items-center justify-between gap-2 rounded-control px-2 py-2 text-left hover:bg-raised"
        >
          <span className="min-w-0">
            <span className="block truncate font-medium"><span className="sr-only">{t.workspace.userMenu} </span>{user.name}</span>
            <span className="block truncate text-sm text-ink-soft">{user.email}</span>
          </span>
          <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-ink-soft" />
        </button>
      }
    >
      <MenuItem icon={theme === "dark" ? Sun : Moon} onSelect={toggleTheme}>
        {theme === "dark" ? t.workspace.lightTheme : t.workspace.darkTheme}
      </MenuItem>
      <MenuItem icon={KeyRound} onSelect={() => router.push("/conectar-claude")}>{t.workspace.connectClaude}</MenuItem>
      <MenuItem icon={LogOut} onSelect={signOut}>{t.account.signOut}</MenuItem>
    </Menu>
  );
}

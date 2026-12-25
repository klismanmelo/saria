import { useEffect, useRef } from "react";

const TYPING = "input, textarea, select, [contenteditable], [role=dialog], [role=menu]";

/**
 * Atalhos do editor. Cada chave é a tecla com seus modificadores, como
 * "mod+shift+z", em que "mod" é Ctrl ou Cmd. A ação que devolve `false` deixa
 * a tecla seguir seu comportamento normal.
 * @param {Record<string, () => unknown>} shortcuts
 */
export function useShortcuts(shortcuts) {
  const current = useRef(shortcuts);
  useEffect(() => {
    current.current = shortcuts;
  });
  useEffect(() => {
    /** @param {KeyboardEvent} event */
    function onKeyDown(event) {
      const target = /** @type {HTMLElement | null} */ (event.target);
      if (event.defaultPrevented || event.altKey || event.isComposing || target?.closest?.(TYPING)) return;
      const digit = event.code.match(/^Digit(\d)$/)?.[1];
      const key = [
        (event.ctrlKey || event.metaKey) && "mod",
        event.shiftKey && "shift",
        (digit ?? event.key).toLowerCase(),
      ].filter(Boolean).join("+");
      const action = Object.hasOwn(current.current, key) ? current.current[key] : undefined;
      if (action && action() !== false) event.preventDefault();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}

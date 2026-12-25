import { createContext, useContext } from "react";
import { useStore } from "zustand";

/**
 * @typedef {object} EditorContextValue
 * @property {import("./store.js").EditorStore} store
 * @property {boolean} editable
 * @property {{ id: string, name: string }[]} diagrams outros diagramas do projeto
 * @property {(diagramId: string) => string} diagramHref
 * @property {ReadonlyMap<string, import("#src/domain/diagrams/proposal.js").Mark>} [marks] o que uma proposta muda, na revisão
 */

export const EditorContext = createContext(/** @type {EditorContextValue | null} */ (null));

export function useEditor() {
  const value = useContext(EditorContext);
  if (!value) throw new Error("useEditor precisa do EditorContext");
  return value;
}

/** @template T @param {(state: import("./store.js").EditorState) => T} selector */
export const useEditorState = (selector) => useStore(useEditor().store, selector);

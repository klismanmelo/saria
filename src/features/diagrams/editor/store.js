import { createStore } from "zustand/vanilla";
import { applyOperations } from "#src/domain/diagrams/operations.js";
import { DomainError } from "#src/domain/errors.js";

/** @typedef {import("#src/domain/diagrams/schema.js").Diagram} Diagram */
/** @typedef {import("#src/domain/diagrams/schema.js").Operation} Operation */
/** @typedef {{ nodes: string[], edges: string[] }} Selection */
/** @typedef {{ operations: Operation[], merge?: string, at: number }} HistoryEntry `operations` desfaz (ou refaz) o passo */
/**
 * @typedef {object} EditorState
 * @property {Diagram} diagram
 * @property {Selection} selection
 * @property {string | null} editing nó ou conexão com o rótulo aberto para edição
 * @property {HistoryEntry[]} past
 * @property {HistoryEntry[]} future
 */
/**
 * @typedef {object} CommitOptions
 * @property {Partial<Selection>} [select] seleção depois da mudança
 * @property {string} [edit] abre o rótulo deste item
 * @property {string} [merge] junta com o passo anterior de mesma chave, como ao digitar
 * @property {boolean} [saved] o servidor já gravou estas operações
 */

const HISTORY_LIMIT = 200;
const MERGE_WINDOW = 1500;

/**
 * Estado do editor. Toda mudança no diagrama entra por `commit`, `undo` ou
 * `redo`, sempre como operações, que também seguem para o salvamento.
 * @param {{ diagram: Diagram, onOperations: (operations: Operation[]) => void, onProblem: (problem: string) => void, now?: () => number }} options
 */
export function createEditorStore({ diagram, onOperations, onProblem, now = Date.now }) {
  /** @type {import("zustand/vanilla").StoreApi<EditorState>} */
  const store = createStore(() => ({
    diagram,
    selection: { nodes: [], edges: [] },
    editing: null,
    past: [],
    future: [],
  }));

  /** @param {Operation[]} operations @param {boolean} [saved] */
  function run(operations, saved = false) {
    const result = applyOperations(store.getState().diagram, operations);
    if (!saved) onOperations(operations);
    return result;
  }

  /** @param {Operation[]} operations @param {CommitOptions} [options] */
  function commit(operations, { select, edit, merge, saved } = {}) {
    if (operations.length === 0) return false;
    const { past, selection, editing } = store.getState();
    let result;
    try {
      result = run(operations, saved);
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      onProblem(String(error.details?.problem));
      return false;
    }
    const last = past.at(-1);
    const at = now();
    const joins = merge !== undefined && last?.merge === merge && at - last.at < MERGE_WINDOW;
    const entry = { operations: joins ? [...result.inverse, ...last.operations] : result.inverse, merge, at };
    store.setState({
      diagram: result.diagram,
      past: [...(joins ? past.slice(0, -1) : past.slice(1 - HISTORY_LIMIT)), entry],
      future: [],
      selection: existing(result.diagram, select ? { nodes: [], edges: [], ...select } : selection),
      editing: edit ?? editing,
    });
    return true;
  }

  /** @param {"past" | "future"} from @param {"past" | "future"} to */
  function travel(from, to) {
    const state = store.getState();
    const entry = state[from].at(-1);
    if (!entry) return;
    const { diagram: next, inverse } = run(entry.operations);
    store.setState({
      diagram: next,
      [from]: state[from].slice(0, -1),
      [to]: [...state[to], { operations: inverse, at: 0 }],
      selection: existing(next, state.selection),
      editing: null,
    });
  }

  return {
    ...store,
    commit,
    undo: () => travel("past", "future"),
    redo: () => travel("future", "past"),
    /** @param {Partial<Selection>} selection */
    select: (selection) => store.setState({ selection: { nodes: [], edges: [], ...selection } }),
    /** @param {string | null} editing */
    edit: (editing) => store.setState({ editing }),
  };
}

/** @typedef {ReturnType<typeof createEditorStore>} EditorStore */

/** Tira da seleção o que deixou de existir. @param {Diagram} diagram @param {Selection} selection @returns {Selection} */
function existing(diagram, selection) {
  const nodes = new Set(diagram.nodes.map((node) => node.id));
  const edges = new Set(diagram.edges.map((edge) => edge.id));
  return { nodes: selection.nodes.filter((id) => nodes.has(id)), edges: selection.edges.filter((id) => edges.has(id)) };
}

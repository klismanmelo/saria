import { createStore } from "zustand/vanilla";

/**
 * O diagrama aberto na tela, publicado pelo editor para o chat saber do que a
 * pessoa está falando. As duas features não se conhecem.
 * @typedef {object} Focus
 * @property {string} id
 * @property {string} name
 * @property {string[]} selection
 * @property {() => Promise<void>} prepare termina o salvamento em curso
 */

/** @type {import("zustand/vanilla").StoreApi<{ diagram: Focus | null }>} */
export const focusStore = createStore(() => ({ diagram: null }));

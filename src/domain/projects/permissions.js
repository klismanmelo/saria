/** @typedef {"OWNER" | "EDITOR" | "COMMENTER" | "VIEWER"} Role */

/** Papéis do menor para o maior alcance. Cada um inclui o que o anterior pode. */
const ROLE_ORDER = /** @type {const} */ (["VIEWER", "COMMENTER", "EDITOR", "OWNER"]);

/** Papel mínimo para cada ação. */
const MINIMUM_ROLE = /** @type {const} */ ({
  "project.view": "VIEWER",
  "diagram.export": "VIEWER",
  "simulation.run": "VIEWER",
  "comment.create": "COMMENTER",
  "suggestion.create": "COMMENTER",
  "ai.use": "COMMENTER",
  "diagram.edit": "EDITOR",
  "suggestion.review": "EDITOR",
  "context.manage": "EDITOR",
  "document.manage": "EDITOR",
  "project.update": "OWNER",
  "project.share": "OWNER",
  "project.delete": "OWNER",
});

/** @typedef {keyof typeof MINIMUM_ROLE} Action */

export const ROLES = ROLE_ORDER;
export const ACTIONS = /** @type {Action[]} */ (Object.keys(MINIMUM_ROLE));

/**
 * Diz se um papel pode executar uma ação. Papel ou ação desconhecidos são negados.
 * @param {Role} role
 * @param {Action} action
 */
export function can(role, action) {
  if (!Object.hasOwn(MINIMUM_ROLE, action)) return false;
  const current = ROLE_ORDER.indexOf(role);
  return current !== -1 && current >= ROLE_ORDER.indexOf(MINIMUM_ROLE[action]);
}

/** Preferências de exibição ficam em cookies para a primeira tela já vir certa. */
export const THEME_COOKIE = "saria_theme";
export const SIDEBAR_COOKIE = "saria_sidebar";
export const CHAT_COOKIE = "saria_chat";

/** @param {string} name @param {string} value */
export function savePreference(name, value) {
  document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`;
}

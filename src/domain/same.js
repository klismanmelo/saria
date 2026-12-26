/** @param {unknown} value */
const stable = (value) =>
  JSON.stringify(value ?? null, (_, inner) =>
    inner && typeof inner === "object" && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : inner,
  );

/** Mesmo conteúdo, sem olhar a ordem das chaves, que o banco não preserva. @param {unknown} a @param {unknown} b */
export const sameContent = (a, b) => stable(a) === stable(b);

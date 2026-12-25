/** Preços em dólares por milhão de tokens. Também são milionésimos de dólar por token. */
export const PRICES = {
  "claude-opus-5-6": { input: 4, cacheWrite: 5, cacheRead: 0.2, output: 20 },
  "claude-sonnet-5-6": { input: 2, cacheWrite: 2.5, cacheRead: 0.1, output: 10 },
};
/** @typedef {keyof typeof PRICES} AiModel */

/** Limites de uma resposta. O raciocínio do modelo também conta como saída. */
export const REPLY = /** @type {const} */ ({
  effort: "medium",
  maxTokens: 32_000,
  /** Chamadas ao modelo em uma mesma resposta: leituras, proposta e correções. */
  maxSteps: 6,
  timeoutMs: 4 * 60 * 1000,
  /** A partir daqui a conversa fica cara e lenta: pede uma nova. */
  maxHistoryTokens: 150_000,
});

/** @typedef {{ inputTokens: number, cacheReadTokens: number, cacheWriteTokens: number, outputTokens: number }} Usage */

/** Custo em milionésimos de dólar. @param {AiModel} model @param {Usage} usage */
export function costOf(model, { inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens }) {
  const price = PRICES[model];
  return Math.ceil(
    inputTokens * price.input +
      cacheWriteTokens * price.cacheWrite +
      cacheReadTokens * price.cacheRead +
      outputTokens * price.output,
  );
}

/** Estimativa por cima do tamanho em tokens, sem consultar a API. @param {string} text */
export const roughTokens = (text) => Math.ceil(text.length / 2.5);

/**
 * Erro previsto pelo sistema. O código é estável e faz parte do contrato com a
 * interface; a mensagem para a pessoa fica em `src/messages`.
 */
export class DomainError extends Error {
  /**
   * @param {ErrorCode} code
   * @param {Record<string, unknown>} [details]
   */
  constructor(code, details) {
    super(code);
    this.name = "DomainError";
    this.code = code;
    this.details = details;
  }
}

/**
 * @typedef {"UNAUTHENTICATED"
 *   | "FORBIDDEN"
 *   | "FORBIDDEN_ORIGIN"
 *   | "INVALID_INPUT"
 *   | "PROJECT_NOT_FOUND"
 *   | "PROJECT_CONFIRMATION_MISMATCH"} ErrorCode
 */

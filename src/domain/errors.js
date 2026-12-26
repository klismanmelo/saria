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
 *   | "PROJECT_CONFIRMATION_MISMATCH"
 *   | "DIAGRAM_NOT_FOUND"
 *   | "DIAGRAM_CONFLICT"
 *   | "DIAGRAM_INVALID"
 *   | "VERSION_NOT_FOUND"
 *   | "PAYLOAD_TOO_LARGE"
 *   | "SIMULATION_NOT_READY"
 *   | "SIMULATION_NOT_FOUND"
 *   | "SCENARIO_NOT_FOUND"
 *   | "SCENARIOS_FULL"
 *   | "CONTEXT_NOT_FOUND"
 *   | "CONTEXT_FULL"
 *   | "SUGGESTION_NOT_FOUND"
 *   | "SUGGESTION_DECIDED"
 *   | "CONVERSATION_NOT_FOUND"
 *   | "AI_CONVERSATION_BUSY"
 *   | "AI_CONVERSATION_TOO_LONG"
 *   | "AI_LIMIT_USER"
 *   | "AI_LIMIT_PROJECT"
 *   | "AI_NOT_CONFIGURED"
 *   | "AI_NO_CREDIT"
 *   | "ACCESS_KEY_NOT_FOUND"
 *   | "ACCESS_KEY_LIMIT"
 *   | "DOCUMENT_NOT_FOUND"
 *   | "DOCUMENT_TYPE"
 *   | "DOCUMENT_EMPTY"
 *   | "DOCUMENT_TOO_LARGE"
 *   | "DOCUMENTS_FULL"
 *   | "DOCUMENT_NOT_READY"
 *   | "AI_BUSY"
 *   | "AI_UNAVAILABLE"
 *   | "AI_TIMEOUT"
 *   | "AI_REFUSED"
 *   | "AI_INVALID_OUTPUT"} ErrorCode
 */

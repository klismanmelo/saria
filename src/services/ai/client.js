import Anthropic from "@anthropic-ai/sdk";
import { REPLY } from "./config.js";
import { DomainError } from "#src/domain/errors.js";
import { env } from "#src/lib/env.js";

/** Único módulo que conhece o SDK da Anthropic. */

/** @typedef {Anthropic.MessageParam} Turn */
/** @typedef {Anthropic.ContentBlock} Block */
/** @typedef {Anthropic.Tool} Tool */
/** @typedef {import("./config.js").Usage} Usage */

/** @type {Anthropic | undefined} */
let client;

export const aiConfigured = () => env().ANTHROPIC_API_KEY !== "";

/** A pessoa cancelou ou fechou a página. */
export class CanceledError extends Error {}

/**
 * Uma chamada ao modelo. Texto e início de ferramentas chegam por `onText` e
 * `onTool` enquanto a resposta é gerada; o resultado só volta inteiro.
 * @param {object} call
 * @param {string} call.system
 * @param {Tool[]} call.tools
 * @param {Turn[]} call.messages
 * @param {AbortSignal} call.cancel
 * @param {AbortSignal} call.deadline
 * @param {(delta: string) => void} call.onText
 * @param {(name: string) => void} call.onTool
 * @param {(usage: Usage) => void} call.onUsage consumo conhecido até o momento
 */
export async function generate({ system, tools, messages, cancel, deadline, onText, onTool, onUsage }) {
  if (!aiConfigured()) throw new DomainError("AI_NOT_CONFIGURED");
  client ??= new Anthropic({ apiKey: env().ANTHROPIC_API_KEY, authToken: null, maxRetries: 2 });
  try {
    const stream = client.messages.stream(
      {
        model: env().AI_MODEL,
        max_tokens: REPLY.maxTokens,
        output_config: { effort: REPLY.effort },
        // Instruções e ferramentas são iguais para todos; o segundo ponto acompanha a conversa.
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        cache_control: { type: "ephemeral" },
        tools,
        messages,
      },
      { signal: AbortSignal.any([cancel, deadline]) },
    );
    for await (const event of stream) {
      if (event.type === "message_start") onUsage(usageOf(event.message.usage));
      else if (event.type === "content_block_start" && event.content_block.type === "tool_use") onTool(event.content_block.name);
      else if (event.type === "content_block_delta" && event.delta.type === "text_delta") onText(event.delta.text);
    }
    const { content, stop_reason, usage } = await stream.finalMessage();
    onUsage(usageOf(usage));
    return { content, stopReason: stop_reason };
  } catch (error) {
    if (cancel.aborted) throw new CanceledError();
    if (deadline.aborted) throw new DomainError("AI_TIMEOUT");
    throw translated(error);
  }
}

/** @param {Anthropic.Usage} usage @returns {Usage} */
const usageOf = (usage) => ({
  inputTokens: usage.input_tokens,
  cacheReadTokens: usage.cache_read_input_tokens ?? 0,
  cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
  outputTokens: usage.output_tokens,
});

/** @param {unknown} error */
function translated(error) {
  const status = error instanceof Anthropic.APIError ? error.status : undefined;
  // Sem saldo, a API responde 400 e só a mensagem diz o motivo; 402 é problema de pagamento.
  const unpaid = status === 402 || (status === 400 && error instanceof Error && /credit balance/i.test(error.message));
  // O corpo do erro pode citar a conversa, então só o código vai para o registro.
  console.error(`[ia] falha na chamada: ${error instanceof Error ? error.constructor.name : typeof error} ${status ?? ""}${unpaid ? " (sem crédito)" : ""}`);
  if (unpaid) return new DomainError("AI_NO_CREDIT");
  if (status === 401 || status === 403) return new DomainError("AI_NOT_CONFIGURED");
  if (status === 429 || status === 529) return new DomainError("AI_BUSY");
  return new DomainError("AI_UNAVAILABLE");
}

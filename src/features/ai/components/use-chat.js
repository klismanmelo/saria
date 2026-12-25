import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api, apiStream } from "#src/lib/api-client.js";
import { focusStore } from "#src/lib/focus.js";

/**
 * @typedef {object} Message
 * @property {string} id
 * @property {string} request
 * @property {string} reply
 * @property {"RUNNING" | "DONE" | "CANCELED" | "FAILED"} status
 * @property {string | null} errorCode
 * @property {import("#src/domain/ai/chat.js").SuggestionView | null} suggestion
 */
/** @typedef {import("#src/domain/documents/document.js").SourceView} SourceView */

/** Conversa aberta e envio de pedidos. @param {string} projectId */
export function useChat(projectId) {
  const base = `/api/projects/${projectId}`;
  const [conversationId, setConversationId] = useState(/** @type {string | null} */ (null));
  const [messages, setMessages] = useState(/** @type {Message[]} */ ([]));
  /** Trechos citados na conversa inteira. */
  const [sources, setSources] = useState(/** @type {SourceView[]} */ ([]));
  const [activity, setActivity] = useState(/** @type {string | null} */ (null));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(/** @type {string | null} */ (null));
  const request = useRef(/** @type {AbortController | null} */ (null));
  /** Descarta a resposta de uma leitura antiga. */
  const reading = useRef(0);

  const load = useCallback(
    /** @param {string} id */
    async (id) => {
      const turn = (reading.current += 1);
      const { conversation } = await api(`${base}/conversations/${id}`);
      if (turn !== reading.current || request.current) return;
      setConversationId(id);
      setSources(conversation.sources);
      setMessages(conversation.messages);
    },
    [base],
  );

  const open = useCallback(
    /** @param {string} id */
    async (id) => {
      setLoading(true);
      setError(null);
      try {
        await load(id);
      } catch (failure) {
        setError(failure instanceof ApiError ? failure.code : "UNEXPECTED");
      } finally {
        setLoading(false);
      }
    },
    [load],
  );

  /** Abre a conversa mais recente. */
  const resume = useCallback(async () => {
    setLoading(true);
    try {
      const { conversations } = await api(`${base}/conversations`);
      if (conversations.length && !request.current) await load(conversations[0].id);
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.code : "UNEXPECTED");
    } finally {
      setLoading(false);
    }
  }, [base, load]);

  /** Relê sem avisar, para mostrar a decisão tomada em uma proposta. */
  const refresh = useCallback(() => {
    if (conversationId && !request.current) load(conversationId).catch(() => {});
  }, [conversationId, load]);

  function start() {
    reading.current += 1;
    setConversationId(null);
    setMessages([]);
    setError(null);
  }

  /** @param {string} text @returns {Promise<boolean>} se o pedido chegou a ser aceito */
  async function send(text) {
    const controller = new AbortController();
    request.current = controller;
    reading.current += 1;
    const key = crypto.randomUUID();
    /** @param {(message: Message) => Partial<Message>} change */
    const update = (change) =>
      setMessages((all) => all.map((message) => (message.id === key ? { ...message, ...change(message) } : message)));
    setError(null);
    setActivity("thinking");
    setMessages((all) => [...all, { id: key, request: text, reply: "", status: "RUNNING", errorCode: null, suggestion: null }]);
    let accepted = false;
    let finished = false;
    try {
      const { diagram } = focusStore.getState();
      await diagram?.prepare();
      await apiStream(`${base}/chat`, {
        signal: controller.signal,
        body: { conversationId, text, diagramId: diagram?.id ?? null, selection: diagram?.selection.slice(0, 200) ?? [] },
        onEvent(event) {
          if (event.type === "started") {
            accepted = true;
            setConversationId(event.conversationId);
          } else if (event.type === "activity") setActivity(event.value);
          else if (event.type === "text") {
            setActivity(null);
            update(({ reply }) => ({ reply: reply + event.delta }));
          } else {
            finished = true;
            setSources((all) => [...all, ...event.sources]);
            update(() => ({ status: event.status, errorCode: event.errorCode, suggestion: event.suggestion }));
          }
        },
      });
      if (!finished) update(() => ({ status: "FAILED", errorCode: "AI_UNAVAILABLE" }));
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : "UNEXPECTED";
      if (controller.signal.aborted) update(() => ({ status: "CANCELED" }));
      else if (accepted) update(() => ({ status: "FAILED", errorCode: code }));
      else {
        // Nem começou: o texto volta para a caixa e a mensagem não fica.
        setMessages((all) => all.filter((message) => message.id !== key));
        setError(code);
      }
    } finally {
      request.current = null;
      setActivity(null);
    }
    return accepted || controller.signal.aborted;
  }

  /** Fechar a conexão interrompe a geração no servidor. */
  const stop = () => request.current?.abort();

  // Um pedido feito em outra janela, ou antes de recarregar a página.
  const last = messages.at(-1);
  const busy = last?.status === "RUNNING";
  useEffect(() => {
    if (!busy || request.current) return;
    const timer = setTimeout(refresh, 3000);
    return () => clearTimeout(timer);
  }, [busy, messages, refresh]);

  return { conversationId, messages, sources, activity, busy, loading, error, open, resume, refresh, start, send, stop };
}

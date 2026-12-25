import { ApiError, api } from "#src/lib/api-client.js";

/** @typedef {import("#src/domain/diagrams/schema.js").Operation} Operation */
/** @typedef {"saved" | "pending" | "saving" | "offline" | "conflict" | "failed"} SaveStatus */

const PAUSE = 800;
const RETRY = [2000, 5000, 15000, 30000];
const MAX_BATCH = 5000;

/**
 * Gravações que ainda não terminaram, por diagrama. Quem abre o diagrama de
 * novo espera por elas para não ler uma revisão antiga.
 * @type {Map<string, Promise<void>>}
 */
const unfinished = new Map();
/** @param {string} url */
export const pendingSave = (url) => unfinished.get(url) ?? Promise.resolve();

/**
 * Salvamento automático: junta as operações, envia uma lista por vez e repete a
 * mesma lista, com o mesmo `saveId`, enquanto a rede falhar.
 * @param {{ url: string, revision: number, onStatus: (status: SaveStatus, code?: string) => void }} options
 */
export function createSaver({ url, revision, onStatus }) {
  /** @type {Operation[]} */
  const queue = [];
  /** @type {{ saveId: string, operations: Operation[] } | null} */
  let batch = null;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  let attempts = 0;
  let stopped = false;
  let sending = false;

  /** @param {number} delay */
  function schedule(delay) {
    clearTimeout(timer);
    timer = setTimeout(send, delay);
  }

  async function send() {
    clearTimeout(timer);
    if (sending || stopped) return;
    batch ??= queue.length ? { saveId: crypto.randomUUID(), operations: queue.splice(0, MAX_BATCH) } : null;
    if (!batch) return;
    sending = true;
    if (attempts === 0) onStatus("saving");
    try {
      const result = await api(url, { method: "POST", body: { revision, ...batch } });
      revision = result.revision;
      batch = null;
      attempts = 0;
      onStatus(queue.length ? "pending" : "saved");
      if (queue.length) schedule(PAUSE);
    } catch (error) {
      const code = error instanceof ApiError ? error.code : "UNEXPECTED";
      if (code === "NETWORK" || code === "UNEXPECTED") {
        onStatus("offline");
        schedule(RETRY[Math.min(attempts++, RETRY.length - 1)]);
      } else {
        stopped = true;
        onStatus(code === "DIAGRAM_CONFLICT" ? "conflict" : "failed", code);
      }
    } finally {
      sending = false;
    }
  }

  const dirty = () => batch !== null || queue.length > 0;

  /** Envia tudo o que falta, sem esperar a pausa. Desiste na primeira falha. */
  async function flush() {
    while (dirty() && !stopped) {
      if (sending) await new Promise((resolve) => setTimeout(resolve, 50));
      else {
        await send();
        if (attempts > 0) return;
      }
    }
  }

  return {
    /** @param {Operation[]} operations */
    push(operations) {
      if (stopped) return;
      queue.push(...operations);
      if (attempts > 0) return;
      onStatus("pending");
      if (!sending) schedule(PAUSE);
    },
    dirty,
    flush,
    /** Tenta agora, em vez de esperar o próximo intervalo. */
    retry() {
      if (attempts > 0) schedule(0);
    },
    revision: () => revision,
    /** O servidor gravou por outro caminho, com tudo daqui já enviado. @param {number} next */
    advance(next) {
      revision = next;
    },
    /** Chamado ao sair da tela. */
    leave() {
      if (!dirty() || stopped) return;
      const done = flush().finally(() => {
        clearTimeout(timer);
        if (unfinished.get(url) === done) unfinished.delete(url);
      });
      unfinished.set(url, done);
    },
    /** A página vai fechar: `keepalive` deixa o envio terminar sem ela. */
    close() {
      if (stopped || !dirty()) return;
      batch ??= { saveId: crypto.randomUUID(), operations: queue.splice(0, MAX_BATCH) };
      void api(url, { method: "POST", keepalive: true, body: { revision, ...batch } }).catch(() => {});
    },
  };
}

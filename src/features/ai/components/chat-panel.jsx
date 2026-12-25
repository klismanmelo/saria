"use client";

import { ArrowUp, ChevronRight, History, LoaderCircle, SquarePen, Square, Trash2, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import { RichText } from "./rich-text.jsx";
import { useChat } from "./use-chat.js";
import { Button } from "#src/components/ui/button.jsx";
import { DateTime } from "#src/components/ui/date-time.jsx";
import { Dialog } from "#src/components/ui/dialog.jsx";
import { IconButton } from "#src/components/ui/icon-button.jsx";
import { Notice } from "#src/components/ui/notice.jsx";
import { useToast } from "#src/components/ui/toast.jsx";
import { REQUEST_MAX } from "#src/domain/ai/chat.js";
import { passagePath, refsIn } from "#src/domain/documents/document.js";
import { api } from "#src/lib/api-client.js";
import { cn } from "#src/lib/cn.js";
import { focusStore } from "#src/lib/focus.js";
import { errorMessage, t } from "#src/messages/pt-br.js";

const text = t.chat;

/** @param {{ projectId: string, access: "ready" | "unconfigured" | "denied", onClose: () => void }} props */
export function ChatPanel({ projectId, access, onClose }) {
  const chat = useChat(projectId);
  const [draft, setDraft] = useState("");
  const [history, setHistory] = useState(false);
  const input = useRef(/** @type {HTMLTextAreaElement | null} */ (null));
  const diagram = useStore(focusStore, (state) => state.diagram);
  const ready = access === "ready";

  const { resume, refresh } = chat;
  useEffect(() => {
    if (ready) void resume();
    input.current?.focus();
  }, [ready, resume]);
  // Voltar de uma revisão muda o endereço: a proposta pode ter sido decidida.
  const place = `${usePathname()}?${useSearchParams()}`;
  const refreshNow = useRef(refresh);
  useEffect(() => {
    refreshNow.current = refresh;
  });
  useEffect(() => refreshNow.current(), [place]);

  async function submit() {
    const request = draft.trim();
    if (!request || chat.busy) return;
    setDraft("");
    if (!(await chat.send(request))) setDraft(request);
  }
  /** No celular o chat cobre a página: sai da frente do que a pessoa abriu. */
  const leaveOnPhone = () => window.matchMedia("(max-width: 47.99rem)").matches && onClose();
  const suggest = (example) => {
    setDraft(example);
    input.current?.focus();
  };

  return (
    <aside
      aria-label={text.title}
      className="hide-in-focus flex w-[23rem] shrink-0 flex-col border-l border-line bg-panel group-has-[[data-review]]/chat:hidden max-md:absolute max-md:inset-0 max-md:z-30 max-md:w-auto max-md:border-l-0"
    >
      <div className="flex min-h-12 items-center gap-0.5 border-b border-line py-1 pr-2 pl-4">
        <h2 className="mr-auto truncate font-semibold">{text.title}</h2>
        {ready && <IconButton label={text.newConversation} icon={SquarePen} disabled={chat.busy || chat.messages.length === 0} onClick={() => { chat.start(); input.current?.focus(); }} />}
        {ready && <IconButton label={text.history} icon={History} disabled={chat.busy} onClick={() => setHistory(true)} />}
        <IconButton label={t.common.close} icon={X} side="left" onClick={onClose} />
      </div>
      {ready ? (
        <>
          <Messages chat={chat} projectId={projectId} onDiagram={diagram !== null} suggest={suggest} onNavigate={leaveOnPhone} />
          <form
            className="grid gap-2 border-t border-line p-3"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            {chat.error && <Notice tone="error">{errorMessage(chat.error)}</Notice>}
            {diagram && (
              <p className="truncate text-sm text-ink-soft">
                {diagram.selection.length ? text.focusSelected(diagram.name, diagram.selection.length) : text.focus(diagram.name)}
              </p>
            )}
            <div className="flex items-end gap-2 rounded-control border border-control bg-canvas p-1.5 focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-accent-ink">
              <textarea
                ref={input}
                aria-label={text.message}
                placeholder={text.placeholder}
                value={draft}
                maxLength={REQUEST_MAX}
                rows={1}
                className="field-sizing-content max-h-48 min-h-9 min-w-0 flex-1 resize-none bg-transparent px-1.5 py-1.5 outline-none placeholder:text-ink-soft"
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  void submit();
                }}
              />
              {chat.busy ? (
                <IconButton variant="secondary" label={text.stop} icon={Square} side="top" onClick={chat.stop} />
              ) : (
                <IconButton type="submit" variant="primary" label={text.send} icon={ArrowUp} side="top" disabled={!draft.trim()} />
              )}
            </div>
          </form>
        </>
      ) : (
        <div className="p-4"><Notice>{access === "denied" ? text.noAccess : text.unavailable}</Notice></div>
      )}
      <Dialog open={history} onOpenChange={setHistory} title={text.history}>
        {history && (
          <HistoryList
            projectId={projectId}
            onOpen={(id) => {
              setHistory(false);
              void chat.open(id);
            }}
            onDeleted={(id) => id === chat.conversationId && chat.start()}
          />
        )}
      </Dialog>
    </aside>
  );
}

function Messages({ chat, projectId, onDiagram, suggest, onNavigate }) {
  const { messages, sources, activity, loading } = chat;
  const list = useRef(/** @type {HTMLDivElement | null} */ (null));
  /** Acompanha o fim, até a pessoa rolar para cima. */
  const following = useRef(true);
  const last = messages.at(-1);
  useEffect(() => {
    if (following.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [last?.reply, last?.status, messages.length, activity]);

  if (messages.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col justify-end gap-3 overflow-y-auto p-4">
        {loading ? (
          <p role="status" className="text-ink-soft">{t.workspace.loading}</p>
        ) : (
          <>
            <p className="text-heading font-semibold">{onDiagram ? text.diagramTitle : text.emptyTitle}</p>
            <ul className="border-t border-line">
              {(onDiagram ? text.diagramExamples : text.examples).map((example) => (
                <li key={example} className="border-b border-line">
                  <button type="button" className="flex w-full items-center justify-between gap-3 py-2.5 text-left text-ink-soft hover:text-ink" onClick={() => suggest(example)}>
                    {example}<ChevronRight aria-hidden className="size-4 shrink-0" />
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-sm text-ink-soft">{text.privacy}</p>
          </>
        )}
      </div>
    );
  }
  return (
    <div
      ref={list}
      tabIndex={0}
      role="region"
      aria-label={text.messages}
      className="min-h-0 flex-1 overflow-y-auto p-4"
      onScroll={({ currentTarget: { scrollHeight, scrollTop, clientHeight } }) => {
        following.current = scrollHeight - scrollTop - clientHeight < 40;
      }}
    >
      <ol className="grid grid-cols-[minmax(0,1fr)] gap-6">
        {messages.map((message) => (
          <li key={message.id} className="grid grid-cols-[minmax(0,1fr)] gap-3">
            <p className="ml-6 justify-self-end rounded-panel bg-raised px-3 py-2 break-words whitespace-pre-line">
              <span className="sr-only">{text.you}: </span>{message.request}
            </p>
            {message.reply && <Reply message={message} sources={sources} projectId={projectId} onNavigate={onNavigate} />}
            {message.suggestion && <ProposalCard projectId={projectId} onNavigate={onNavigate} suggestion={message.suggestion} />}
            {message.status === "FAILED" && <Notice tone="error">{errorMessage(message.errorCode)}</Notice>}
            {message.status === "CANCELED" && <p className="text-sm text-ink-soft">{text.canceled}</p>}
          </li>
        ))}
      </ol>
      <p role="status" className={cn("flex items-center gap-2 text-ink-soft", chat.busy ? "mt-3" : "sr-only")}>
        {chat.busy ? (
          <><LoaderCircle aria-hidden className="size-4 animate-spin" />{text.activity[activity ?? "writing"]}</>
        ) : last?.status === "DONE" ? text.finished : ""}
      </p>
    </div>
  );
}

/** A resposta com um número em cada citação e a lista das fontes no fim. */
function Reply({ message: { reply, status }, sources, projectId, onNavigate }) {
  const refs = refsIn(reply);
  /** @param {string} ref */
  const sourceOf = (ref) => sources.find((source) => source.ref === ref);
  /** Várias citações do mesmo trecho usam o mesmo número. */
  const cited = refs.flatMap((ref) => sourceOf(ref) ?? []);
  /** @param {string} ref */
  function cite(ref) {
    const source = sourceOf(ref);
    // Enquanto a resposta chega, as fontes ainda não foram conferidas.
    if (!source) return status === "RUNNING" ? null : <span className="text-sm text-ink-soft"> ({text.lostSource})</span>;
    const number = cited.indexOf(source) + 1;
    return (
      <Link href={passagePath(projectId, source)} onClick={onNavigate} aria-label={text.source(number, source.name)} className="ml-0.5 rounded-control bg-raised px-1 text-sm font-semibold text-accent-ink hover:underline">
        {number}
      </Link>
    );
  }
  return (
    <div>
      <span className="sr-only">{text.ai}: </span>
      <RichText cite={cite}>{status === "RUNNING" ? reply.replace(/\[\[?[0-9a-f-]*\]?$/, "") : reply}</RichText>
      {cited.length > 0 && (
        <div className="mt-3 border-t border-line pt-2 text-sm">
          <p className="font-semibold">{text.sources}</p>
          <ol className="mt-1 grid list-decimal gap-1 pl-5">
            {cited.map((source) => (
              <li key={source.ref} className="break-words">
                <Link href={passagePath(projectId, source)} onClick={onNavigate} className="underline underline-offset-2">{source.name}</Link>
                {(source.page || source.section) && <span className="text-ink-soft">, {source.page ? t.document.page(source.page) : source.section}</span>}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

function ProposalCard({ projectId, onNavigate, suggestion: { id, name, diagramId, status } }) {
  const base = `/projetos/${projectId}`;
  const pending = status === "PENDING";
  const href = !pending ? `${base}/diagramas/${diagramId}` : diagramId ? `${base}/diagramas/${diagramId}?proposta=${id}` : `${base}/propostas/${id}`;
  return (
    <div className={cn("border-l-4 bg-raised px-3 py-2.5", pending ? "border-accent" : status === "REJECTED" ? "border-control" : "border-created")}>
      <p className="font-medium break-words">{diagramId && pending ? `${t.proposal.changes} ${name}` : name}</p>
      <p className="text-sm text-ink-soft">{t.proposal.status[status]}</p>
      {(pending || diagramId) && (
        <Button asChild variant={pending ? "primary" : "secondary"} className="mt-2.5 h-9">
          <Link href={href} onClick={onNavigate}>{pending ? t.proposal.review : t.proposal.openDiagram}</Link>
        </Button>
      )}
    </div>
  );
}

function HistoryList({ projectId, onOpen, onDeleted }) {
  const base = `/api/projects/${projectId}/conversations`;
  const toast = useToast();
  const [conversations, setConversations] = useState(/** @type {{ id: string, title: string, updatedAt: string }[] | null} */ (null));
  useEffect(() => {
    let active = true;
    api(base)
      .then(({ conversations: found }) => active && setConversations(found))
      .catch((failure) => toast(errorMessage(failure.code), "error"));
    return () => {
      active = false;
    };
  }, [base, toast]);

  async function remove(id) {
    try {
      await api(`${base}/${id}`, { method: "DELETE" });
      setConversations((all) => all?.filter((conversation) => conversation.id !== id) ?? null);
      onDeleted(id);
    } catch (failure) {
      toast(errorMessage(failure.code), "error");
    }
  }
  if (!conversations) return <p role="status" className="text-ink-soft">{t.workspace.loading}</p>;
  if (conversations.length === 0) return <p className="text-ink-soft">{text.noHistory}</p>;
  return (
    <ul className="border-t border-line">
      {conversations.map(({ id, title, updatedAt }) => (
        <li key={id} className="flex items-center gap-2 border-b border-line">
          <button type="button" className="min-w-0 flex-1 py-2.5 text-left" onClick={() => onOpen(id)}>
            <span className="block truncate font-medium">{title}</span>
            <span className="block text-sm text-ink-soft"><DateTime value={updatedAt} time /></span>
          </button>
          <IconButton label={text.deleteConversation(title)} icon={Trash2} side="left" onClick={() => remove(id)} />
        </li>
      ))}
    </ul>
  );
}

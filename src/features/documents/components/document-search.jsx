"use client";

import { Search, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "#src/components/ui/button.jsx";
import { IconButton } from "#src/components/ui/icon-button.jsx";
import { useToast } from "#src/components/ui/toast.jsx";
import { passagePath } from "#src/domain/documents/document.js";
import { ApiError, api } from "#src/lib/api-client.js";
import { errorMessage, t } from "#src/messages/pt-br.js";

const text = t.document;

export function DocumentSearch({ projectId }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState(/** @type {any[] | null} */ (null));
  const [pending, setPending] = useState(false);
  const toast = useToast();

  async function search(event) {
    event.preventDefault();
    if (!query.trim()) return setResults(null);
    setPending(true);
    try {
      setResults((await api(`/api/projects/${projectId}/documents/search?q=${encodeURIComponent(query)}`)).results);
    } catch (error) {
      toast(errorMessage(error instanceof ApiError ? error.code : undefined), "error");
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <form role="search" onSubmit={search} className="mt-3 flex gap-2">
        <input
          type="search"
          aria-label={text.search}
          placeholder={text.search}
          value={query}
          maxLength={300}
          onChange={(event) => setQuery(event.target.value)}
          className="h-10 min-w-0 flex-1 rounded-control border border-control bg-canvas px-3 placeholder:text-ink-soft"
        />
        <Button type="submit" variant="secondary" loading={pending}><Search aria-hidden className="size-4" />{text.searchAction}</Button>
      </form>
      <p role="status" className={results ? "mt-3 flex min-h-9 items-center justify-between font-medium" : "sr-only"}>
        {results && text.results(results.length)}
        {results && <IconButton label={text.clear} icon={X} onClick={() => { setResults(null); setQuery(""); }} />}
      </p>
      {results !== null && results.length > 0 && (
        <ol aria-label={text.search} className="mb-8 border-t border-line">
          {results.map((passage) => (
            <li key={passage.ref} className="relative border-b border-line px-2 py-2.5 hover:bg-panel">
              <Link href={passagePath(projectId, passage)} className="font-medium after:absolute after:inset-0">
                {passage.name}{(passage.page || passage.section) && `, ${passage.page ? text.page(passage.page) : passage.section}`}
              </Link>
              <p className="break-words text-ink-soft"><Excerpt>{passage.excerpt}</Excerpt></p>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

/** A busca marca as palavras encontradas com caracteres de controle. */
function Excerpt({ children }) {
  return children.split(/(\u0002[^\u0003]*\u0003)/).map((part, i) =>
    part.startsWith("\u0002") ? <mark key={i} className="bg-transparent font-semibold text-ink">{part.slice(1, -1)}</mark> : part,
  );
}

import { describe, expect, test } from "vitest";
import { contentMatches, currentStatus, refOf, refsIn, typeOfFile } from "#src/domain/documents/document.js";
import { splitDocument } from "#src/domain/documents/split.js";

/** @param {string} text */
const bytes = (text) => new TextEncoder().encode(text);

describe("divisão em trechos", () => {
  test("cada trecho do Markdown sabe a seção em que está", () => {
    const text = "Abertura.\n\n# Pagamento\n\nTexto.\n\n## Estorno\n\nEm 7 dias.\n\n```\n# comentário, não título\n```\n\n# Entrega\n\nFim.";
    expect(splitDocument("MARKDOWN", [text]).map(({ section }) => section)).toEqual([null, "Pagamento", "Pagamento › Estorno", "Entrega"]);
  });

  test("um trecho do PDF nunca mistura páginas, e página vazia não gera trecho", () => {
    expect(splitDocument("PDF", ["Um.", "", "Três."])).toEqual([
      { page: 1, section: null, text: "Um." },
      { page: 3, section: null, text: "Três." },
    ]);
  });

  test("texto longo é dividido sem perder nada", () => {
    const paragraph = "Uma frase do documento com várias palavras. ".repeat(100).trim();
    const text = `${paragraph}\n\n${"x".repeat(5000)}\n\n${paragraph}`;
    const parts = splitDocument("TXT", [text]);
    expect(Math.max(...parts.map((part) => part.text.length))).toBeLessThanOrEqual(1800);
    const flat = (/** @type {string} */ value) => value.replace(/\s/g, "");
    expect(flat(parts.map((part) => part.text).join(""))).toBe(flat(text));
  });

  test("tira o que o banco recusa e aceita quebra de linha do Windows", () => {
    expect(splitDocument("TXT", ["\ufeffa\u0000b\r\n\r\nc"])).toEqual([{ page: null, section: null, text: "ab\n\nc" }]);
    expect(splitDocument("TXT", [" \n\n "])).toEqual([]);
  });
});

test("o tipo vem da extensão e é confirmado pelo conteúdo", () => {
  expect(["a.PDF", "b.md", "c.txt", "d.exe", "pdf"].map(typeOfFile)).toEqual(["PDF", "MARKDOWN", "TXT", null, null]);
  expect(contentMatches("PDF", bytes("%PDF-1.7"))).toBe(true);
  expect(contentMatches("PDF", bytes("<html>"))).toBe(false);
  expect(contentMatches("TXT", bytes("%PDF-1.7"))).toBe(false);
  expect(contentMatches("TXT", bytes("a\u0000b"))).toBe(false);
});

test("um processamento parado no meio vira falha", () => {
  const document = { status: "PROCESSING", failure: null, startedAt: new Date(0) };
  expect(currentStatus(document, new Date(60_000)).status).toBe("PROCESSING");
  expect(currentStatus(document, new Date(3_600_000))).toEqual({ status: "FAILED", failure: "INTERRUPTED" });
});

test("acha as referências de uma resposta, sem repetir", () => {
  const ref = refOf("01a2af65-d62f-75f9-a997-0e55fc444495", 7);
  expect(ref).toBe("fc444495-7");
  expect(refsIn(`Sim [[${ref}]] e [[${ref}]], não [[outro]] nem [[fc444495]].`)).toEqual([ref]);
});

import { compare } from "#src/domain/diagrams/proposal.js";
import { renderSvg } from "#src/features/diagrams/svg.js";

const escape = (/** @type {unknown} */ value) => String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const usd = (/** @type {number} */ micros) => `US$ ${(micros / 1e6).toFixed(3)}`;
/** Aproximação suficiente para quebrar linhas fora do navegador. @type {import("#src/features/diagrams/svg.js").Measure} */
const measure = (text, { size, weight }) => text.length * size * (weight > 500 ? 0.58 : 0.54);
/** @param {number[]} values @param {number} share */
const percentile = (values, share) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * share) - 1] ?? 0;
const KINDS = { create: "Criação", change: "Mudança", question: "Pergunta" };
const MARKS = { added: "criados", changed: "alterados", removed: "removidos" };

/** Página única com cada pedido, a resposta, o desenho, o custo e o tempo. @param {any} summary */
export function reportHtml({ model, date, total, approved, results }) {
  const costs = results.map((/** @type {any} */ { costMicros }) => costMicros);
  const times = results.map((/** @type {any} */ { ms }) => ms);
  const facts = [
    ["Conferências automáticas", `${approved} de ${results.length}`],
    ["Custo total", usd(total)],
    ["Custo médio", usd(total / Math.max(1, results.length))],
    ["Custo mais alto", usd(Math.max(0, ...costs))],
    ["Tempo mediano", `${(percentile(times, 0.5) / 1000).toFixed(0)} s`],
    ["Tempo, 95% dos pedidos", `${(percentile(times, 0.95) / 1000).toFixed(0)} s`],
  ];
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Avaliação da IA</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:70rem;margin:2rem auto;padding:0 1rem;color:#13202b}dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(11rem,1fr));gap:1rem}dt,.meta{color:#465966;font-size:.875rem}dd{margin:0;font-size:1.25rem;font-weight:600}section{border-top:1px solid #c3d0d8;padding:1.5rem 0}h2{font-size:1.125rem;margin:0}.reply{white-space:pre-line;max-width:46rem}.bad{color:#b02a1a}.good{color:#11693c}svg{max-width:100%;height:auto;max-height:44rem;border:1px solid #c3d0d8}</style>
<h1>Avaliação da IA</h1><p class="meta">${escape(model)}, ${escape(new Date(date).toLocaleString("pt-BR"))}</p>
<dl>${facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${escape(value)}</dd></div>`).join("")}</dl>
${results.map(section).join("\n")}</html>`;
}

/** @param {any} result */
function section({ number, kind, text, reply, problems, costMicros, ms, firstSignal, fixes, usage, before, diagram, proposalName }) {
  const output = usage.reduce((/** @type {number} */ sum, /** @type {any} */ call) => sum + call.outputTokens, 0);
  const meta = [
    KINDS[/** @type {keyof typeof KINDS} */ (kind)], usd(costMicros), `${(ms / 1000).toFixed(0)} s no total`,
    firstSignal !== null && `primeiro sinal em ${(firstSignal / 1000).toFixed(1)} s`,
    `${usage.length} chamada(s), ${output} tokens de saída`, fixes > 0 && `${fixes} correção(ões)`,
  ].filter(Boolean);
  let changes = "";
  if (kind === "change" && diagram) {
    const { diagram: merged, marks } = compare(before, diagram);
    const label = (/** @type {any} */ item) => item.label || "conexão sem rótulo";
    changes = Object.entries(MARKS)
      .map(([mark, title]) => [title, [...merged.nodes, ...merged.edges].filter((item) => marks.get(item.id) === mark).map(label)])
      .filter(([, items]) => items.length)
      .map(([title, items]) => `<li>${title}: ${escape(/** @type {string[]} */ (items).join(", "))}</li>`)
      .join("");
  }
  return `<section><h2>${number}. ${escape(text)}</h2><p class="meta">${escape(meta.join(", "))}</p>
${problems.length ? `<ul class="bad">${problems.map((/** @type {string} */ problem) => `<li>${escape(problem)}</li>`).join("")}</ul>` : '<p class="good">Passou nas conferências automáticas.</p>'}
<p class="reply">${escape(reply)}</p>${changes && `<ul>${changes}</ul>`}${diagram ? renderSvg(diagram, { title: proposalName, measure }).svg : ""}</section>`;
}

/**
 * Avalia a IA com 30 pedidos reais e mede o custo de cada um. Usa o mesmo
 * caminho do chat, com a chave e o banco do `.env`, e COBRA na conta da Anthropic.
 *
 *   npm run ai:eval                 mostra o que vai fazer e a estimativa, sem gastar
 *   npm run ai:eval -- --run        faz os 30 pedidos
 *   npm run ai:eval -- --run --only 4,16 --max-usd 1
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { CASES, CONTEXT, DIAGRAMS } from "./cases.js";
import { check } from "./check.js";
import { reportHtml } from "./report.js";
import { asChanges, itemsOf, toOperations } from "#src/domain/diagrams/proposal.js";
import { emptyDiagram } from "#src/domain/diagrams/schema.js";
import { SYSTEM, TOOLS } from "#src/features/ai/prompt.js";
import { aiConfigured, startReply } from "#src/features/ai/service.js";
import { addContext } from "#src/features/context/service.js";
import { planProposal } from "#src/features/diagrams/plan.js";
import { createDiagram, getDiagram, getSuggestion } from "#src/features/diagrams/service.js";
import { createProject } from "#src/features/projects/service.js";
import { db } from "#src/lib/db.js";
import { env } from "#src/lib/env.js";
import { costOf, roughTokens } from "#src/services/ai/config.js";

const { values: options } = parseArgs({
  options: {
    run: { type: "boolean", default: false },
    only: { type: "string" },
    "max-usd": { type: "string", default: "6" },
  },
});
const PARALLEL = 3;
const maxUsd = Number(options["max-usd"]);
const wanted = options.only?.split(",").map(Number);
const cases = CASES.map((item, i) => ({ ...item, number: i + 1 })).filter(({ number }) => !wanted || wanted.includes(number));
const model = env().AI_MODEL;
const usd = (/** @type {number} */ micros) => `US$ ${(micros / 1e6).toFixed(3)}`;

// De 1.500 a 6.000 tokens de saída por pedido, com o raciocínio, lendo as instruções do cache.
const fixed = roughTokens(SYSTEM + JSON.stringify(TOOLS)) * 0.7;
const estimate = [1500, 6000].map(
  (outputTokens) => cases.length * costOf(model, { inputTokens: 0, cacheReadTokens: fixed, cacheWriteTokens: 1500, outputTokens }),
);
console.log(`${cases.length} pedidos com ${model}. Estimativa: de ${usd(estimate[0])} a ${usd(estimate[1])}. Limite: US$ ${maxUsd}.`);
if (!aiConfigured()) {
  console.error("Falta ANTHROPIC_API_KEY no .env.");
  process.exit(1);
}
if (!options.run) {
  console.log("Nada foi enviado. Para fazer os pedidos e pagar por eles: npm run ai:eval -- --run");
  process.exit(0);
}
if (!(maxUsd > 0)) throw new Error("--max-usd precisa ser maior que zero");
Object.assign(env(), { AI_LIMIT_USER_USD: maxUsd, AI_LIMIT_PROJECT_USD: maxUsd });

// Uma conta e um projeto só para isto, apagados no fim.
const id = crypto.randomUUID();
const user = await db().user.create({ data: { id, name: "Avaliação da IA", email: `avaliacao-${id}@exemplo.invalid`, emailVerified: true } });
const actor = { userId: user.id, name: user.name, email: user.email };
/** @type {string | undefined} */
let projectId;
/** @type {any[]} */
const results = [];
try {
  ({ id: projectId } = await createProject(actor, { name: "Loja virtual", description: "Vender produtos pela internet para todo o Brasil." }));
  for (const item of CONTEXT) await addContext(actor, projectId, item);
  /** @type {Record<string, string>} */
  const diagramIds = {};
  for (const [key, { name, type, nodes, edges }] of Object.entries(DIAGRAMS)) {
    const empty = emptyDiagram(/** @type {any} */ (type));
    let next = 0;
    const operations = toOperations(empty, asChanges(/** @type {any} */ ({ summary: "", nodes, edges })), (prefix) => `${prefix}_${key}_${(next += 1)}`);
    const { diagram: content } = planProposal(empty, operations);
    diagramIds[key] = (await createDiagram(actor, projectId, { name, type, content })).id;
  }

  const queue = [...cases];
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        const result = await evaluate(item, projectId ?? "", diagramIds);
        results.push(result);
        // Sem chave válida ou sem crédito, os outros pedidos falhariam igual.
        if (["AI_NO_CREDIT", "AI_NOT_CONFIGURED"].includes(result.errorCode)) queue.length = 0;
        const state = result.problems.length ? `✗ ${result.problems.join("; ")}` : "✓";
        console.log(`${String(item.number).padStart(2)}. ${usd(result.costMicros)} ${(result.ms / 1000).toFixed(0)} s ${state} | ${item.text}`);
      }
    }),
  );
} finally {
  if (projectId) await db().project.delete({ where: { id: projectId } });
  await db().user.delete({ where: { id: user.id } });
  await db().$disconnect();
}

/** @param {any} item @param {string} project @param {Record<string, string>} diagramIds */
async function evaluate(item, project, diagramIds) {
  const diagramId = item.on ? diagramIds[item.on] : null;
  const before = diagramId ? (await getDiagram(actor, { id: project, diagramId })).content : null;
  const started = Date.now();
  let text = "";
  let fixes = 0;
  /** @type {number | null} */
  let firstSignal = null;
  /** @type {any} */
  let final = {};
  const { run, messageId } = await startReply(actor, project, { text: item.text, diagramId });
  await run((event) => {
    if (event.type === "text") text += event.delta;
    if (event.type === "activity" && event.value === "fixing") fixes += 1;
    if (event.type === "text" || (event.type === "activity" && event.value === "proposing")) firstSignal ??= Date.now() - started;
    if (event.type === "finished") final = event;
  }, new AbortController().signal);
  const ms = Date.now() - started;
  const suggestion = final.suggestion ? await getSuggestion(actor, { id: project, suggestionId: final.suggestion.id }) : null;
  const plan = suggestion && planProposal(before && suggestion.diagramId ? before : emptyDiagram(/** @type {any} */ (suggestion.type)), suggestion.operations);
  const usage = await db().aiUsage.findMany({ where: { messageId }, select: { costMicros: true, inputTokens: true, cacheReadTokens: true, cacheWriteTokens: true, outputTokens: true } });
  const answer = {
    ...item, text: item.text, reply: text, ms, firstSignal, fixes, usage,
    costMicros: usage.reduce((sum, call) => sum + call.costMicros, 0),
    status: final.status, errorCode: final.errorCode,
    before, diagram: plan?.diagram ?? null, proposalName: suggestion?.name ?? null, proposalType: suggestion?.type ?? null,
    items: suggestion ? itemsOf(suggestion.operations) : [],
  };
  return { ...answer, problems: check(answer) };
}

results.sort((a, b) => a.number - b.number);
const total = results.reduce((sum, { costMicros }) => sum + costMicros, 0);
const approved = results.filter(({ problems }) => problems.length === 0).length;
mkdirSync("avaliacao-ia", { recursive: true });
const file = `avaliacao-ia/${new Date().toISOString().slice(0, 16).replace(":", "-")}`;
const summary = { model, date: new Date().toISOString(), total, approved, results };
writeFileSync(`${file}.json`, JSON.stringify(summary, null, 2));
writeFileSync(`${file}.html`, reportHtml(summary));
console.log(`\n${approved} de ${results.length} passaram nas conferências automáticas. Custo total ${usd(total)}, média de ${usd(total / Math.max(1, results.length))} por pedido.`);
console.log(`Abra ${file}.html para ver cada resposta e cada desenho.`);

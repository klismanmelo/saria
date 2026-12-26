import { z } from "zod";
import { planProposal } from "./plan.js";
import { applyOperations } from "#src/domain/diagrams/operations.js";
import { asChanges, changesProposal, decisionSchema, itemsOf, newDiagramProposal, toOperations } from "#src/domain/diagrams/proposal.js";
import { assertValidDiagram } from "#src/domain/diagrams/rules.js";
import {
  DIAGRAM_NAME_MAX,
  createDiagramSchema,
  createVersionSchema,
  emptyDiagram,
  operationsSchema,
  renameDiagramSchema,
  restoreVersionSchema,
  saveDiagramSchema,
} from "#src/domain/diagrams/schema.js";
import { DomainError } from "#src/domain/errors.js";
import { rulesProposal, rulesToOperations } from "#src/domain/simulation/contract.js";
import { authorizeProject } from "#src/features/projects/service.js";
import {
  findDiagram,
  findDiagramSummary,
  findLastVersion,
  findSuggestion,
  findVersion,
  insertDiagram,
  insertSuggestion,
  listPendingSuggestions,
  insertVersion,
  listDiagramNamesOf,
  listDiagramsFor,
  listVersionsFor,
  rejectSuggestionRow,
  removeDiagram,
  renameDiagramRow,
  replaceContent,
} from "./repository.js";

/** @typedef {import("#src/lib/auth.js").Actor} Actor */
/** @typedef {{ id: string, diagramId: string }} DiagramRef projeto e diagrama, como nas rotas */

/** Durante a edição, guarda uma versão automática no máximo a cada intervalo. */
const AUTO_VERSION_INTERVAL = 10 * 60 * 1000;

/**
 * Confere a permissão no projeto antes de tocar no diagrama.
 * @param {Actor} actor @param {DiagramRef} ref
 * @param {import("#src/domain/projects/permissions.js").Action} action
 */
async function scopeFor(actor, { id: projectId, diagramId }, action) {
  await authorizeProject(actor, projectId, action);
  if (!z.uuid().safeParse(diagramId).success) throw new DomainError("DIAGRAM_NOT_FOUND");
  return { projectId, diagramId, userId: actor.userId };
}

/** @template T @param {T | null} value @param {"DIAGRAM_NOT_FOUND" | "VERSION_NOT_FOUND"} [code] @returns {T} */
function found(value, code = "DIAGRAM_NOT_FOUND") {
  if (value === null) throw new DomainError(code);
  return value;
}

/** @param {Actor} actor */
export const listDiagramNames = (actor) => listDiagramNamesOf(actor.userId);

/** @param {Actor} actor @param {string} projectId */
export async function listDiagrams(actor, projectId) {
  await authorizeProject(actor, projectId, "project.view");
  return listDiagramsFor(projectId, actor.userId);
}

/** @param {Actor} actor @param {DiagramRef} ref */
export const getDiagramSummary = async (actor, ref) =>
  found(await findDiagramSummary(await scopeFor(actor, ref, "project.view")));

/** @param {Actor} actor @param {DiagramRef} ref */
export async function getDiagram(actor, ref) {
  const { lastSaveId: _, ...diagram } = found(await findDiagram(await scopeFor(actor, ref, "project.view")));
  return diagram;
}

/** @param {Actor} actor @param {string} projectId @param {unknown} input */
export async function createDiagram(actor, projectId, input) {
  await authorizeProject(actor, projectId, "diagram.edit");
  const { name, type, content = emptyDiagram(type) } = createDiagramSchema.parse(input);
  if (content.type !== type) throw new DomainError("INVALID_INPUT");
  assertValidDiagram(content);
  return insertDiagram(projectId, actor.userId, { name, type, content });
}

/** @param {Actor} actor @param {DiagramRef} ref @param {unknown} input */
export async function renameDiagram(actor, ref, input) {
  const scope = await scopeFor(actor, ref, "diagram.edit");
  const { name } = renameDiagramSchema.parse(input);
  const current = found(await findDiagramSummary(scope));
  if (name === current.name) return current;
  await renameDiagramRow(scope, current.name, name);
  return { ...current, name };
}

/** @param {Actor} actor @param {DiagramRef} ref */
export async function deleteDiagram(actor, ref) {
  const scope = await scopeFor(actor, ref, "diagram.edit");
  const { name } = found(await findDiagramSummary(scope));
  await removeDiagram(scope, name);
}

/**
 * Aplica as operações sobre o conteúdo guardado. O servidor nunca aceita um
 * diagrama pronto: ele refaz a mudança e valida o resultado.
 * @param {Actor} actor @param {DiagramRef} ref @param {unknown} input
 */
export async function saveDiagram(actor, ref, input) {
  const scope = await scopeFor(actor, ref, "diagram.edit");
  const { revision, saveId, operations } = saveDiagramSchema.parse(input);
  const current = found(await findDiagram(scope));
  // A resposta da tentativa anterior se perdeu, mas a gravação aconteceu.
  if (current.lastSaveId === saveId) return { revision: current.revision };
  if (current.revision !== revision) throw new DomainError("DIAGRAM_CONFLICT");
  const { diagram } = applyOperations(current.content, operations);
  const snapshot = (await needsAutoVersion(scope, current))
    ? { reason: /** @type {const} */ ("AUTO"), content: current.content }
    : undefined;
  const saved = await replaceContent(scope, { revision, saveId, content: diagram, snapshot });
  if (!saved) throw new DomainError("DIAGRAM_CONFLICT");
  return { revision: revision + 1 };
}

/** @param {Awaited<ReturnType<typeof scopeFor>>} scope @param {{ content: { nodes: unknown[] }, createdAt: Date }} current */
async function needsAutoVersion(scope, current) {
  if (current.content.nodes.length === 0) return false;
  const last = (await findLastVersion(scope))?.createdAt ?? current.createdAt;
  return Date.now() - last.getTime() >= AUTO_VERSION_INTERVAL;
}

/** @param {Actor} actor @param {DiagramRef} ref */
export async function listVersions(actor, ref) {
  const scope = await scopeFor(actor, ref, "project.view");
  found(await findDiagramSummary(scope));
  return listVersionsFor(scope);
}

/** @param {Actor} actor @param {DiagramRef} ref @param {unknown} input */
export async function createVersion(actor, ref, input) {
  const scope = await scopeFor(actor, ref, "diagram.edit");
  const { name } = createVersionSchema.parse(input);
  const { revision, content } = found(await findDiagram(scope));
  return insertVersion(scope, { name, revision, content });
}

/** @param {Actor} actor @param {DiagramRef & { versionId: string }} ref */
export async function getVersion(actor, ref) {
  const scope = await scopeFor(actor, ref, "project.view");
  const valid = z.uuid().safeParse(ref.versionId).success;
  return found(valid ? await findVersion(scope, ref.versionId) : null, "VERSION_NOT_FOUND");
}

/** Volta a uma versão e guarda o estado atual, para restaurar também ter volta. @param {Actor} actor @param {DiagramRef & { versionId: string }} ref @param {unknown} input */
export async function restoreVersion(actor, ref, input) {
  const scope = await scopeFor(actor, ref, "diagram.edit");
  const { revision } = restoreVersionSchema.parse(input);
  const version = await getVersion(actor, ref);
  const current = found(await findDiagram(scope));
  const saved = await replaceContent(scope, {
    revision,
    content: version.content,
    snapshot: { reason: "RESTORE", content: current.content },
    event: "diagram.restored",
  });
  if (!saved) throw new DomainError("DIAGRAM_CONFLICT");
}

/** @param {"n" | "e"} prefix */
const newId = (prefix) => `${prefix}_${crypto.randomUUID().slice(0, 13)}`;

/** Confere a estrutura e as regras do tipo antes de guardar. @param {import("#src/domain/diagrams/schema.js").Diagram} diagram @param {import("#src/domain/diagrams/schema.js").Operation[]} operations */
function checkedOperations(diagram, operations) {
  if (operations.length === 0) throw new DomainError("DIAGRAM_INVALID", { problem: "NO_CHANGES" });
  const parsed = operationsSchema.parse(operations);
  planProposal(diagram, parsed);
  return parsed;
}

/**
 * Guarda a proposta de um diagrama novo. Nada é criado até alguém aceitar.
 * @param {Actor} actor @param {string} projectId @param {string | null} messageId @param {unknown} input
 */
export async function proposeDiagram(actor, projectId, messageId, input) {
  await authorizeProject(actor, projectId, "suggestion.create");
  const proposal = newDiagramProposal.parse(input);
  const empty = emptyDiagram(proposal.type);
  const { name } = createDiagramSchema.parse({ name: proposal.name.slice(0, DIAGRAM_NAME_MAX), type: proposal.type });
  const operations = checkedOperations(empty, toOperations(empty, asChanges(proposal), newId));
  return insertSuggestion(
    { projectId, userId: actor.userId },
    { messageId, diagramId: null, name, type: proposal.type, summary: proposal.summary, operations },
  );
}

/** Guarda a proposta de alteração de um diagrama. @param {Actor} actor @param {string} projectId @param {string | null} messageId @param {unknown} input */
export async function proposeChanges(actor, projectId, messageId, input) {
  const { diagram_id: diagramId, ...changes } = changesProposal.parse(input);
  return suggest(actor, { id: projectId, diagramId }, messageId, changes.summary, (content) => toOperations(content, changes, newId));
}

/** Guarda a proposta de regras da simulação de um fluxograma. @param {Actor} actor @param {string} projectId @param {string | null} messageId @param {unknown} input */
export async function proposeRules(actor, projectId, messageId, input) {
  const { diagram_id: diagramId, summary, ...rules } = rulesProposal.parse(input);
  return suggest(actor, { id: projectId, diagramId }, messageId, summary, (content) => rulesToOperations(content, rules));
}

/**
 * @param {Actor} actor @param {DiagramRef} ref @param {string | null} messageId @param {string} summary
 * @param {(content: import("#src/domain/diagrams/schema.js").Diagram) => import("#src/domain/diagrams/schema.js").Operation[]} operationsFor
 */
async function suggest(actor, ref, messageId, summary, operationsFor) {
  const scope = await scopeFor(actor, ref, "suggestion.create");
  const { name, type, content } = found(await findDiagram(scope));
  const operations = checkedOperations(content, operationsFor(content));
  return insertSuggestion(scope, { messageId, diagramId: scope.diagramId, name, type, summary, operations });
}

/** Propostas vindas de fora do chat, à espera de decisão. @param {Actor} actor @param {string} projectId */
export async function listProposals(actor, projectId) {
  await authorizeProject(actor, projectId, "project.view");
  return listPendingSuggestions({ projectId, userId: actor.userId });
}

/** @param {Actor} actor @param {{ id: string, suggestionId: string }} ref */
export async function getSuggestion(actor, { id: projectId, suggestionId }) {
  await authorizeProject(actor, projectId, "project.view");
  const valid = z.uuid().safeParse(suggestionId).success;
  const suggestion = valid ? await findSuggestion({ projectId, userId: actor.userId }, suggestionId) : null;
  if (!suggestion) throw new DomainError("SUGGESTION_NOT_FOUND");
  return suggestion;
}

/**
 * Aceita, inteira ou em parte, ou recusa. O servidor refaz o plano sobre o
 * diagrama atual e guarda a versão anterior.
 * @param {Actor} actor @param {{ id: string, suggestionId: string }} ref @param {unknown} input
 */
export async function decideSuggestion(actor, ref, input) {
  await authorizeProject(actor, ref.id, "suggestion.review");
  const choice = decisionSchema.parse(input);
  const suggestion = await getSuggestion(actor, ref);
  if (suggestion.status !== "PENDING") throw new DomainError("SUGGESTION_DECIDED");
  const scope = { projectId: ref.id, userId: actor.userId };
  if (choice.decision === "reject") {
    await rejectSuggestionRow(scope, suggestion.id);
    return { status: /** @type {const} */ ("REJECTED") };
  }
  const accepted = choice.items && new Set(choice.items);
  /** @param {{ items: unknown[] }} plan */
  const decisionFor = ({ items }) => {
    if (items.length === 0) throw new DomainError("INVALID_INPUT");
    const all = items.length === itemsOf(suggestion.operations).length;
    return { suggestionId: suggestion.id, status: /** @type {"ACCEPTED" | "PARTIAL"} */ (all ? "ACCEPTED" : "PARTIAL") };
  };

  if (suggestion.diagramId === null) {
    const type = createDiagramSchema.shape.type.parse(suggestion.type);
    const plan = planProposal(emptyDiagram(type), suggestion.operations, accepted);
    const decision = decisionFor(plan);
    const diagram = await insertDiagram(ref.id, actor.userId, { name: suggestion.name, type, content: plan.diagram }, decision);
    return { status: decision.status, diagramId: diagram.id };
  }
  const { diagramId } = suggestion;
  const current = found(await findDiagram({ ...scope, diagramId }));
  if (choice.revision !== current.revision) throw new DomainError("DIAGRAM_CONFLICT");
  const plan = planProposal(current.content, suggestion.operations, accepted);
  const decision = decisionFor(plan);
  const saved = await replaceContent(
    { ...scope, diagramId },
    {
      revision: current.revision,
      content: plan.diagram,
      snapshot: { reason: "PROPOSAL", content: current.content },
      event: "diagram.proposal",
      decision,
    },
  );
  if (!saved) throw new DomainError("DIAGRAM_CONFLICT");
  return { status: decision.status, diagramId, revision: current.revision + 1, operations: plan.operations };
}

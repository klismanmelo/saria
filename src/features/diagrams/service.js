import { z } from "zod";
import { applyOperations } from "#src/domain/diagrams/operations.js";
import { assertValidDiagram } from "#src/domain/diagrams/rules.js";
import {
  createDiagramSchema,
  createVersionSchema,
  emptyDiagram,
  renameDiagramSchema,
  restoreVersionSchema,
  saveDiagramSchema,
} from "#src/domain/diagrams/schema.js";
import { DomainError } from "#src/domain/errors.js";
import { authorizeProject } from "#src/features/projects/service.js";
import {
  findDiagram,
  findDiagramSummary,
  findLastVersion,
  findVersion,
  insertDiagram,
  insertVersion,
  listDiagramNamesOf,
  listDiagramsFor,
  listVersionsFor,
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

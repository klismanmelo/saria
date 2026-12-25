import { z } from "zod";
import { countItems, insertItem, listItems, removeItem, updateItem } from "./repository.js";
import { CONTEXT_ITEMS_MAX, contextItemSchema } from "#src/domain/context/context.js";
import { DomainError } from "#src/domain/errors.js";
import { authorizeProject } from "#src/features/projects/service.js";

/** @typedef {import("#src/lib/auth.js").Actor} Actor */
/** @typedef {{ id: string, itemId: string }} ItemRef projeto e item, como nas rotas */

/** @param {Actor} actor @param {string} projectId */
export async function listContext(actor, projectId) {
  await authorizeProject(actor, projectId, "project.view");
  return listItems({ projectId, userId: actor.userId });
}

/** @param {Actor} actor @param {string} projectId @param {unknown} input */
export async function addContext(actor, projectId, input) {
  await authorizeProject(actor, projectId, "context.manage");
  const item = contextItemSchema.parse(input);
  const scope = { projectId, userId: actor.userId };
  if ((await countItems(scope)) >= CONTEXT_ITEMS_MAX) throw new DomainError("CONTEXT_FULL");
  return insertItem(scope, item);
}

/** @param {Actor} actor @param {ItemRef} ref @param {(scope: { projectId: string, userId: string }) => Promise<boolean>} change */
async function changeItem(actor, { id: projectId, itemId }, change) {
  await authorizeProject(actor, projectId, "context.manage");
  const valid = z.uuid().safeParse(itemId).success;
  if (!valid || !(await change({ projectId, userId: actor.userId }))) throw new DomainError("CONTEXT_NOT_FOUND");
}

/** @param {Actor} actor @param {ItemRef} ref @param {unknown} input */
export async function editContext(actor, ref, input) {
  const item = contextItemSchema.parse(input);
  await changeItem(actor, ref, (scope) => updateItem(scope, ref.itemId, item));
}

/** @param {Actor} actor @param {ItemRef} ref */
export const deleteContext = (actor, ref) => changeItem(actor, ref, (scope) => removeItem(scope, ref.itemId));

import { db } from "#src/lib/db.js";

/** @typedef {{ projectId: string, userId: string }} Scope */
/** @typedef {import("#src/domain/context/context.js").ContextItem} ContextItem */

/** @param {Scope} scope */
const inProject = ({ projectId, userId }) => ({ projectId, project: { members: { some: { userId } } } });
const fields = /** @type {const} */ ({ id: true, kind: true, text: true });

/** @param {Scope} scope */
export const listItems = (scope) =>
  db().projectContext.findMany({ where: inProject(scope), select: fields, orderBy: { createdAt: "asc" } });

/** @param {Scope} scope */
export const countItems = (scope) => db().projectContext.count({ where: inProject(scope) });

/** @param {Scope} scope @param {ContextItem} data */
export const insertItem = ({ projectId }, data) => db().projectContext.create({ data: { ...data, projectId }, select: fields });

/** @param {Scope} scope @param {string} id @param {ContextItem} data */
export const updateItem = async (scope, id, data) =>
  (await db().projectContext.updateMany({ where: { id, ...inProject(scope) }, data })).count > 0;

/** @param {Scope} scope @param {string} id */
export const removeItem = async (scope, id) =>
  (await db().projectContext.deleteMany({ where: { id, ...inProject(scope) } })).count > 0;

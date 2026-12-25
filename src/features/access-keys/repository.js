import { db } from "#src/lib/db.js";

/** @param {string} userId */
export const listKeysOf = (userId) =>
  db().accessKey.findMany({
    where: { userId },
    select: { id: true, name: true, createdAt: true, lastUsedAt: true },
    orderBy: { createdAt: "desc" },
  });

/** @param {string} userId */
export const countKeys = (userId) => db().accessKey.count({ where: { userId } });

/** @param {{ userId: string, name: string, hash: string }} data */
export const insertKey = (data) => db().accessKey.create({ data, select: { id: true } });

/** @param {string} userId @param {string} id */
export const removeKey = async (userId, id) => (await db().accessKey.deleteMany({ where: { id, userId } })).count > 0;

/** @param {string} hash */
export const findKey = (hash) =>
  db().accessKey.findUnique({
    where: { hash },
    select: { id: true, lastUsedAt: true, user: { select: { id: true, name: true, email: true } } },
  });

/** @param {string} id */
export const touchKey = (id) => db().accessKey.updateMany({ where: { id }, data: { lastUsedAt: new Date() } });

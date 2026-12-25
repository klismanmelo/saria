import { db } from "#src/lib/db.js";

/**
 * Todo acesso a projeto passa por aqui e exige o usuário que pede. Um projeto de
 * que a pessoa não participa é indistinguível de um que não existe.
 */

const projectFields = /** @type {const} */ ({
  id: true,
  name: true,
  description: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
});

/** @param {string} userId */
export async function listProjectsOf(userId) {
  const rows = await db().projectMember.findMany({
    where: { userId },
    select: { role: true, project: { select: projectFields } },
    orderBy: { project: { updatedAt: "desc" } },
  });
  return rows.map(({ role, project }) => ({ ...project, role }));
}

/** @param {string} projectId @param {string} userId */
export async function findProjectFor(projectId, userId) {
  const row = await db().projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
    select: { role: true, project: { select: projectFields } },
  });
  return row ? { ...row.project, role: row.role } : null;
}

/**
 * @param {string} userId
 * @param {import("#src/domain/projects/project.js").CreateProjectInput} input
 */
export async function insertProject(userId, input) {
  const project = await db().project.create({
    data: {
      ...input,
      members: { create: { userId, role: "OWNER" } },
      activities: { create: { actorId: userId, type: "project.created" } },
    },
    select: projectFields,
  });
  return { ...project, role: /** @type {const} */ ("OWNER") };
}

/**
 * Grava a mudança e seus eventos juntos.
 * @param {string} projectId
 * @param {string} userId
 * @param {{ name?: string, description?: string, archivedAt?: Date | null }} changes
 * @param {import("#src/domain/projects/project.js").ProjectEvent[]} events
 */
export async function saveProjectUpdate(projectId, userId, changes, events) {
  await db().project.update({
    where: { id: projectId, members: { some: { userId } } },
    data: { ...changes, activities: { create: events.map((event) => ({ ...event, actorId: userId })) } },
  });
}

/** @param {string} projectId @param {string} userId */
export async function removeProject(projectId, userId) {
  await db().project.delete({ where: { id: projectId, members: { some: { userId } } } });
}

/** @param {string} projectId @param {string} userId */
export function listProjectActivity(projectId, userId) {
  return db().activityEvent.findMany({
    where: { projectId, project: { members: { some: { userId } } } },
    select: { id: true, type: true, data: true, createdAt: true, actor: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
}

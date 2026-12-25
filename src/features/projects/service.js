import { z } from "zod";
import { DomainError } from "#src/domain/errors.js";
import { can } from "#src/domain/projects/permissions.js";
import {
  assertDeleteConfirmation,
  createProjectSchema,
  deleteProjectSchema,
  planProjectUpdate,
  updateProjectSchema,
} from "#src/domain/projects/project.js";
import {
  findProjectFor,
  insertProject,
  listProjectActivity,
  listProjectsOf,
  removeProject,
  saveProjectUpdate,
} from "./repository.js";

/** @typedef {import("#src/lib/auth.js").Actor} Actor */
/** @typedef {NonNullable<Awaited<ReturnType<typeof findProjectFor>>>} ProjectView */

/**
 * Carrega o projeto e confere a permissão. Quem não participa recebe "não
 * encontrado"; quem participa sem o papel necessário recebe "sem permissão".
 * @param {Actor} actor
 * @param {string} projectId
 * @param {import("#src/domain/projects/permissions.js").Action} action
 */
export async function authorizeProject(actor, projectId, action) {
  const validId = z.uuid().safeParse(projectId).success;
  const project = validId ? await findProjectFor(projectId, actor.userId) : null;
  if (!project) throw new DomainError("PROJECT_NOT_FOUND");
  if (!can(project.role, action)) throw new DomainError("FORBIDDEN");
  return project;
}

/** @param {Actor} actor */
export const listProjects = (actor) => listProjectsOf(actor.userId);

/** @param {Actor} actor @param {string} projectId */
export const getProject = (actor, projectId) => authorizeProject(actor, projectId, "project.view");

/** @param {Actor} actor @param {string} projectId */
export async function getProjectActivity(actor, projectId) {
  await authorizeProject(actor, projectId, "project.view");
  return listProjectActivity(projectId, actor.userId);
}

/** @param {Actor} actor @param {unknown} input */
export const createProject = async (actor, input) =>
  insertProject(actor.userId, createProjectSchema.parse(input));

/** @param {Actor} actor @param {string} projectId @param {unknown} input */
export async function updateProject(actor, projectId, input) {
  const project = await authorizeProject(actor, projectId, "project.update");
  const { changes, events } = planProjectUpdate(project, updateProjectSchema.parse(input), new Date());
  if (events.length === 0) return project;
  await saveProjectUpdate(projectId, actor.userId, changes, events);
  return authorizeProject(actor, projectId, "project.view");
}

/** @param {Actor} actor @param {string} projectId @param {unknown} input */
export async function deleteProject(actor, projectId, input) {
  const project = await authorizeProject(actor, projectId, "project.delete");
  assertDeleteConfirmation(project.name, deleteProjectSchema.parse(input).confirmName);
  await removeProject(projectId, actor.userId);
}

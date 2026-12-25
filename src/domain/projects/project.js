import { z } from "zod";
import { DomainError } from "../errors.js";

export const PROJECT_NAME_MAX = 80;
export const PROJECT_DESCRIPTION_MAX = 500;

const name = z
  .string()
  .transform((value) => value.trim().replace(/\s+/g, " "))
  .pipe(z.string().min(1, "NAME_REQUIRED").max(PROJECT_NAME_MAX, "NAME_TOO_LONG"));

const description = z
  .string()
  .transform((value) => value.trim())
  .pipe(z.string().max(PROJECT_DESCRIPTION_MAX, "DESCRIPTION_TOO_LONG"));

export const createProjectSchema = z.strictObject({
  name,
  description: description.default(""),
});

export const updateProjectSchema = z
  .strictObject({
    name: name.optional(),
    description: description.optional(),
    archived: z.boolean().optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), "NOTHING_TO_UPDATE");

export const deleteProjectSchema = z.strictObject({ confirmName: z.string() });

/** @typedef {z.output<typeof createProjectSchema>} CreateProjectInput */
/** @typedef {z.output<typeof updateProjectSchema>} UpdateProjectInput */

/** @typedef {"project.created" | "project.renamed" | "project.described" | "project.archived" | "project.restored"} ProjectEventType */
/** @typedef {{ type: ProjectEventType, data: Record<string, string> }} ProjectEvent */

/**
 * Calcula o que muda em um projeto e os eventos que descrevem a mudança.
 * Campos iguais ao valor atual são ignorados, para o histórico não registrar ruído.
 * @param {{ name: string, description: string, archivedAt: Date | null }} current
 * @param {UpdateProjectInput} input
 * @param {Date} now
 */
export function planProjectUpdate(current, input, now) {
  /** @type {{ name?: string, description?: string, archivedAt?: Date | null }} */
  const changes = {};
  /** @type {ProjectEvent[]} */
  const events = [];

  if (input.name !== undefined && input.name !== current.name) {
    changes.name = input.name;
    events.push({ type: "project.renamed", data: { from: current.name, to: input.name } });
  }
  if (input.description !== undefined && input.description !== current.description) {
    changes.description = input.description;
    events.push({ type: "project.described", data: {} });
  }
  if (input.archived !== undefined && input.archived !== (current.archivedAt !== null)) {
    changes.archivedAt = input.archived ? now : null;
    events.push({ type: input.archived ? "project.archived" : "project.restored", data: {} });
  }
  return { changes, events };
}

/**
 * A exclusão não tem volta, então exige o nome exato do projeto.
 * @param {string} projectName
 * @param {string} confirmation
 */
export function assertDeleteConfirmation(projectName, confirmation) {
  if (confirmation.trim() !== projectName) throw new DomainError("PROJECT_CONFIRMATION_MISMATCH");
}

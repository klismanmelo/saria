import "server-only";
import { notFound } from "next/navigation";
import { DomainError } from "#src/domain/errors.js";

/**
 * Em páginas, projeto inexistente e projeto sem permissão mostram a mesma tela.
 * @template T
 * @param {Promise<T>} promise
 * @returns {Promise<T>}
 */
export async function orNotFound(promise) {
  try {
    return await promise;
  } catch (error) {
    if (error instanceof DomainError) notFound();
    throw error;
  }
}

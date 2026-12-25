import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";

/** Entra pelo AuthFlux de mentira, que aceita qualquer nome e e-mail. */
export async function signUp(page, name, email = `${name.toLowerCase()}-${randomUUID()}@exemplo.com`) {
  await page.goto("/entrar");
  await page.getByRole("button", { name: "Continuar com o AuthFlux" }).click();
  await page.getByLabel("Nome").fill(name);
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/projetos$/);
  return email;
}

export async function createProject(page, name, description = "") {
  await page.getByRole("button", { name: "Criar projeto" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nome").fill(name);
  await dialog.getByLabel("Objetivo").fill(description);
  await dialog.getByRole("button", { name: "Criar projeto" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page).toHaveTitle(`${name} | SArIA`);
}

/** Verificação automática de WCAG 2.1 AA. */
export async function expectAccessible(page) {
  // Ao navegar, o Next.js troca o conteúdo e o título chega instantes depois.
  await expect(page).toHaveTitle(/SArIA/);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const summary = violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target).join(", ")}`);
  expect(summary, page.url()).toEqual([]);
}

/** Cria um diagrama a partir da página do projeto e espera o editor abrir. */
export async function createDiagram(page, name, type) {
  await page.getByRole("button", { name: "Criar diagrama" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nome").fill(name);
  await dialog.getByRole("radio", { name: type }).check({ force: true });
  await dialog.getByRole("button", { name: "Criar diagrama" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByRole("toolbar", { name: "Elementos" })).toBeVisible();
}

/** Adiciona pela paleta e nomeia no próprio desenho. */
export async function addElement(page, kind, label) {
  await page.getByRole("button", { name: `Adicionar ${kind}`, exact: true }).click();
  const input = page.getByRole("textbox", { name: "Rótulo" }).and(page.locator("textarea"));
  await expect(input).toBeFocused();
  await input.fill(label);
  await input.press("Enter");
  await expect(element(page, label)).toBeVisible();
}

export const element = (page, label) => page.locator(".react-flow__node").filter({ hasText: label });
/** No diagrama de sequência só o cabeçalho do participante recebe cliques. */
export const HEADER = { position: { x: 30, y: 14 } };
export const saved = (page) => expect(page.getByRole("status").filter({ hasText: /^Salvo$/ })).toBeVisible();

/** Arrasta o centro de um elemento pela distância dada. */
export async function dragBy(page, locator, dx, dy) {
  const box = await locator.boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 5 });
  await page.mouse.move(x + dx, y + dy, { steps: 5 });
  await page.mouse.up();
}

/** Puxa uma conexão da borda de um elemento até um ponto da tela. */
export async function pullFrom(page, locator, side, to) {
  await locator.hover();
  const handle = await locator.locator(`[data-handleid=${side}]`).boundingBox();
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
}

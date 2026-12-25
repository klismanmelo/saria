import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";

const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://localhost:8025";
export const PASSWORD = "senha-bem-comprida";

/** Espera a mensagem chegar na caixa de teste e devolve o link dela. */
export async function linkFromEmail(to, subject) {
  let link;
  await expect
    .poll(async () => {
      const query = encodeURIComponent(`to:"${to}" subject:"${subject}"`);
      const { messages } = await (await fetch(`${MAILPIT_URL}/api/v1/search?query=${query}`)).json();
      if (!messages.length) return false;
      const { Text } = await (await fetch(`${MAILPIT_URL}/api/v1/message/${messages[0].ID}`)).json();
      link = Text.match(/https?:\S+/)[0];
      return true;
    })
    .toBe(true);
  return link;
}

export const newEmail = (name) => `${name}-${randomUUID()}@exemplo.com`;

export async function signUp(page, name) {
  const email = newEmail(name.toLowerCase());
  await page.goto("/criar-conta");
  await page.getByLabel("Nome").fill(name);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByRole("heading", { name: "Confira seu e-mail" })).toBeVisible();
  await page.goto(await linkFromEmail(email, "Confirme"));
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
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const summary = violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target).join(", ")}`);
  expect(summary, page.url()).toEqual([]);
}

import { expect, test } from "@playwright/test";
import { createProject, signUp } from "./helpers.js";

test("ciclo de vida de um projeto", async ({ page }) => {
  await signUp(page, "Ana");
  await expect(page.getByRole("heading", { name: "Comece pelo primeiro projeto" })).toBeVisible();
  await createProject(page, "Loja virtual", "Vender online.");
  await expect(page.getByText("Ana criou o projeto")).toBeVisible();

  await page.getByRole("link", { name: "Configurações" }).click();
  await page.getByLabel("Nome").fill("Loja nova");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  const sidebar = page.getByRole("navigation", { name: "Projetos" });
  await expect(sidebar.getByRole("link", { name: "Loja nova" })).toBeVisible();

  await page.getByRole("button", { name: "Arquivar" }).click();
  await expect(page.getByRole("button", { name: "Restaurar" })).toBeVisible();
  await expect(sidebar.getByRole("link", { name: "Loja nova" })).toBeHidden();
  await page.getByRole("button", { name: "Restaurar" }).click();
  await expect(sidebar.getByRole("link", { name: "Loja nova" })).toBeVisible();

  await page.getByRole("button", { name: "Excluir projeto" }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: "Excluir projeto" });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel("Digite o nome").fill("Loja nova");
  await confirm.click();
  await expect(page).toHaveURL(/\/projetos$/);
  await expect(page.getByRole("heading", { name: "Comece pelo primeiro projeto" })).toBeVisible();
});

test("o endereço de um projeto não abre para outra pessoa", async ({ page, browser }) => {
  await signUp(page, "Ana");
  await createProject(page, "Projeto secreto");
  const other = await (await browser.newContext()).newPage();
  await signUp(other, "Bia");
  for (const suffix of ["", "/configuracoes"]) {
    await other.goto(page.url() + suffix);
    await expect(other.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
    await expect(other.getByText("Projeto secreto")).toHaveCount(0);
  }
});

test("cria projeto e navega só com o teclado", async ({ page }) => {
  await signUp(page, "Caio");
  await page.getByRole("button", { name: "Criar projeto" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog").getByRole("button", { name: "Fechar" })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.type("Folha");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Folha" })).toBeVisible();

  const search = page.getByRole("searchbox", { name: "Buscar projeto" });
  await page.keyboard.press("Control+b");
  await expect(search).toBeHidden();
  await page.reload();
  await expect(search).toBeHidden();
  await page.keyboard.press("Control+k");
  await expect(search).toBeFocused();
  await page.keyboard.type("fólha");
  await expect(page.getByRole("navigation", { name: "Projetos" }).getByRole("link", { name: "Folha" })).toBeVisible();
  await page.keyboard.type("xyz");
  await expect(page.getByText("Nenhum projeto com esse nome.")).toBeVisible();
});

test("em tela pequena, a navegação abre como gaveta", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await signUp(page, "Duda");
  await createProject(page, "Agenda");
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("link", { name: "Todos os projetos" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "Projetos" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

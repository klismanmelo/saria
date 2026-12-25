import { expect, test } from "@playwright/test";
import { signUp } from "./helpers.js";

test("entrada pelo AuthFlux, saída e volta para a mesma conta", async ({ page }) => {
  await page.goto("/projetos");
  await expect(page).toHaveURL(/\/entrar$/);
  const email = await signUp(page, "Ana");
  await page.getByRole("button", { name: "Conta de Ana" }).click();
  await page.getByRole("menuitem", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  await page.goto("/projetos");
  await expect(page).toHaveURL(/\/entrar$/);
  await signUp(page, "Ana", email);
  await expect(page.getByRole("button", { name: "Conta de Ana" })).toBeVisible();
});

test("volta inválida do AuthFlux explica o que fazer", async ({ page }) => {
  await page.goto("/api/auth/callback/authflux?code=x&state=invalido");
  await expect(page.getByText("Não foi possível entrar. Tente de novo.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continuar com o AuthFlux" })).toBeVisible();
});

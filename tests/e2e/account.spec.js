import { expect, test } from "@playwright/test";
import { PASSWORD, linkFromEmail, newEmail, signUp } from "./helpers.js";

test("cadastro, confirmação, recuperação de senha e saída", async ({ page }) => {
  const email = await signUp(page, "Ana");
  await page.getByRole("button", { name: "Conta de Ana" }).click();
  await page.getByRole("menuitem", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  await page.goto("/projetos");
  await expect(page).toHaveURL(/\/entrar$/);

  await page.getByRole("link", { name: "Esqueci minha senha" }).click();
  await expect(page.getByRole("heading", { name: "Recuperar senha" })).toBeVisible();
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Enviar link" }).click();
  await expect(page.getByText("Se houver uma conta")).toBeVisible();
  await page.goto(await linkFromEmail(email, "nova senha"));
  await page.getByLabel("Nova senha").fill("outra-senha-comprida");
  await page.getByRole("button", { name: "Salvar nova senha" }).click();
  await page.getByRole("link", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Entrar" })).toBeVisible();

  const enter = async (password) => {
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha").fill(password);
    await page.getByRole("button", { name: "Entrar" }).click();
  };
  await enter(PASSWORD);
  await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();
  await enter("outra-senha-comprida");
  await expect(page).toHaveURL(/\/projetos$/);
});

test("quem não confirmou o e-mail pode pedir outro link ao entrar", async ({ page }) => {
  const email = newEmail("bia");
  await page.goto("/criar-conta");
  await page.getByLabel("Nome").fill("Bia");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Criar conta" }).click();
  await page.getByRole("link", { name: "Voltar para entrar" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Entrar" })).toBeVisible();
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("Confirme seu e-mail antes de entrar.")).toBeVisible();
  await page.getByRole("button", { name: "Reenviar confirmação" }).click();
  await expect(page.getByText("enviamos um novo link").first()).toBeVisible();
});

test("link de confirmação inválido explica o que fazer", async ({ page }) => {
  await page.goto("/api/auth/verify-email?token=invalido&callbackURL=/confirmar-email");
  await expect(page.getByText("Este link expirou ou já foi usado.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reenviar confirmação" })).toBeVisible();
});

test("enviar antes de o JavaScript carregar não expõe a senha no endereço", async ({ browser, baseURL }) => {
  const page = await (await browser.newContext({ javaScriptEnabled: false, baseURL })).newPage();
  for (const path of ["/entrar", "/redefinir-senha?token=x"]) {
    await page.goto(path);
    const email = page.locator("input[name=email]");
    if (await email.count()) await email.fill("ana@exemplo.com");
    await page.getByRole("textbox", { name: /senha/i }).fill(PASSWORD);
    await page.locator("form button[type=submit]").click();
    await page.waitForLoadState();
    expect(page.url()).not.toContain(PASSWORD);
    await expect(page.getByRole("textbox", { name: /senha/i })).toHaveValue("");
  }
});

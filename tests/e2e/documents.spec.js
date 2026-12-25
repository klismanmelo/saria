import { expect, test } from "@playwright/test";
import { makePdf } from "../support/pdf.js";
import { createProject, expectAccessible, signUp } from "./helpers.js";

const policy = makePdf([
  ["Política de pagamento", "Aceitamos Pix e cartão de crédito."],
  ["Estorno", "O estorno de um pagamento com cartão acontece em até 7 dias úteis."],
]);

const section = (page) => page.getByRole("region", { name: "Documentos" });

async function upload(page, name, buffer) {
  await section(page).getByRole("button", { name: "Enviar documento" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Arquivo").setInputFiles({ name, mimeType: "application/octet-stream", buffer });
  await dialog.getByRole("button", { name: "Enviar documento" }).click();
  await expect(dialog).toBeHidden();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signUp(page, "Ana");
  await createProject(page, "Loja");
});

test("envia um PDF, pergunta à IA e abre o trecho citado", async ({ page }) => {
  await upload(page, "Politica de estorno.pdf", policy);
  await expect(section(page).getByRole("link", { name: "Politica de estorno" })).toBeVisible();
  await expect(section(page).getByRole("search")).toBeVisible();

  await page.getByRole("button", { name: "IA", exact: true }).click();
  const chat = page.getByRole("complementary", { name: "IA do projeto" });
  await chat.getByLabel("Mensagem para a IA").fill("Consulte o prazo de estorno");
  await page.keyboard.press("Enter");
  await expect(chat.getByText("Fontes")).toBeVisible();
  await expectAccessible(page);
  await chat.getByRole("link", { name: "Fonte 1: Politica de estorno" }).click();
  await expect(page).toHaveURL(/trecho=2/);
  const cited = page.locator("#trecho-2");
  await expect(cited.getByText("Trecho citado")).toBeVisible();
  await expect(cited).toContainText("7 dias úteis");
  await expect(cited).toBeInViewport();
  await expectAccessible(page);

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Baixar original" }).click();
  expect((await download).suggestedFilename()).toBe("Politica de estorno.pdf");

  // A citação continua depois de recarregar.
  await page.reload();
  await expect(chat.getByRole("link", { name: "Fonte 1: Politica de estorno" })).toBeVisible();
});

test("busca, explica o PDF sem texto, edita e exclui", async ({ page }) => {
  await upload(page, "digitalizado.pdf", makePdf([[]]));
  await expect(section(page).getByText("Sem texto extraível")).toBeVisible();
  await upload(page, "acesso.md", Buffer.from("# Acesso\n\nA autenticação usa um provedor externo."));
  await section(page).getByRole("searchbox").fill("autenticacao");
  await page.keyboard.press("Enter");
  await expect(section(page).getByText("1 trecho encontrado")).toBeVisible();
  await expectAccessible(page);
  await section(page).getByRole("link", { name: "acesso, Acesso" }).click();
  await expect(page.getByText("Trecho citado")).toBeVisible();
  await page.getByRole("link", { name: "Loja", exact: true }).last().click();

  await section(page).getByRole("button", { name: "Opções: digitalizado" }).click();
  await page.getByRole("menuitem", { name: "Editar" }).click();
  await page.getByRole("dialog").getByLabel("Nome").fill("Contrato assinado");
  await page.getByRole("dialog").getByRole("button", { name: "Salvar" }).click();
  await section(page).getByRole("button", { name: "Opções: Contrato assinado" }).click();
  await page.getByRole("menuitem", { name: "Excluir" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Excluir" }).click();
  await expect(section(page).getByText("Contrato assinado")).toBeHidden();
});

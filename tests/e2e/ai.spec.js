import { expect, test } from "@playwright/test";
import { createProject, element, expectAccessible, saved, signUp } from "./helpers.js";

const chat = (page) => page.getByRole("complementary", { name: "IA do projeto" });
const review = (page) => page.getByRole("complementary", { name: "Proposta da IA" });
const nodes = (page) => page.locator(".react-flow__node");
const edges = (page) => page.locator(".react-flow__edge");

async function ask(page, text) {
  await chat(page).getByLabel("Mensagem para a IA").fill(text);
  await page.keyboard.press("Enter");
}
async function openReview(page) {
  await chat(page).getByRole("link", { name: "Revisar proposta" }).click();
  await expect(review(page)).toBeVisible();
  await expect(chat(page)).toBeHidden();
}
async function createSignUpFlow(page) {
  await ask(page, "Crie o fluxo de cadastro");
  await openReview(page);
  await page.getByRole("button", { name: "Aceitar tudo" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Cadastro" })).toBeVisible();
  await expect(page.getByRole("toolbar", { name: "Elementos" })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  // Largura em que chat e desenho aparecem lado a lado.
  await page.setViewportSize({ width: 1440, height: 900 });
  await signUp(page, "Ana");
  await createProject(page, "Loja");
  await page.getByRole("button", { name: "IA", exact: true }).click();
});

test("cria um diagrama pelo chat, só depois de aceitar", async ({ page }) => {
  const project = page.url();
  await ask(page, "Crie o fluxo de cadastro");
  await expect(chat(page).getByText("Montei o cadastro")).toBeVisible();
  // Pedir não cria nada.
  await page.reload();
  await expect(page.locator("#conteudo").getByText("Nenhum diagrama ainda")).toBeVisible();
  // A conversa continua depois de recarregar.
  await openReview(page);
  await expect(nodes(page)).toHaveCount(5);
  await page.getByRole("button", { name: "Decidir depois" }).click();
  await expect(page).toHaveURL(project);
  await openReview(page);
  await page.getByRole("button", { name: "Aceitar tudo" }).click();
  await expect(page).toHaveURL(/diagramas/);
  await expect(nodes(page)).toHaveCount(5);
  await expect(chat(page).getByText("Aceita", { exact: true })).toBeVisible();
});

test("revisa uma mudança no desenho, aceita parte e desfaz", async ({ page }) => {
  await createSignUpFlow(page);
  await ask(page, "Mude para esperar a confirmação");
  await openReview(page);
  // Criado, alterado e removido aparecem juntos, com texto além da cor.
  await expect(element(page, "Confirmou em 24 h?")).toContainText("Novo");
  await expect(element(page, "Enviar link")).toContainText("Alterado");
  await expect(page.locator(".react-flow__edgelabel-renderer")).toContainText("Removido");
  await expect(nodes(page)).toHaveCount(7);

  // Recusar um elemento leva junto as conexões que dependem dele.
  await page.getByRole("checkbox", { name: "Criar decisão: Confirmou em 24 h?" }).uncheck();
  const dependent = page.getByRole("checkbox", { name: "Criar conexão: Enviar link → Confirmou em 24 h?" });
  await expect(dependent).toBeDisabled();
  await expect(dependent).not.toBeChecked();
  await expect(nodes(page)).toHaveCount(6);
  await page.getByRole("checkbox", { name: "Remover conexão: Enviar link → Conta criada" }).uncheck();
  await page.getByRole("checkbox", { name: "Criar fim: Cadastro expirado" }).uncheck();
  await page.getByRole("button", { name: "Aceitar 1 de 7" }).click();

  await expect(element(page, "Enviar link")).toBeVisible();
  await expect(nodes(page)).toHaveCount(5);
  await expect(chat(page).getByText("Aceita em parte")).toBeVisible();

  // Aceitar entra no histórico do editor e continua salvando depois.
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(element(page, "Enviar confirmação")).toBeVisible();
  await saved(page);
  await page.reload();
  await expect(element(page, "Enviar confirmação")).toBeVisible();
  await expect(edges(page)).toHaveCount(5);
  await page.getByRole("button", { name: "Versões" }).click();
  await expect(page.getByText("Antes da proposta da IA")).toBeVisible();
});

test("revisa regras propostas e simula o fluxo com elas", async ({ page }) => {
  await createSignUpFlow(page);
  await ask(page, "Defina as regras");
  await openReview(page);
  await expect(review(page)).toContainText("Nova regra: Recebe idade (número)");
  await expect(review(page)).toContainText("Quando seguir: Nos outros casos → se idade é maior ou igual a 18");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Aceitar tudo" }).click();
  await page.getByRole("button", { name: "Simular", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Simulação" });
  await panel.getByLabel("idade").fill("20");
  await panel.getByRole("button", { name: "Iniciar simulação" }).click();
  await expect(panel).toContainText("Terminou em Conta criada.");
});

test("recusar deixa o diagrama como estava", async ({ page }) => {
  await createSignUpFlow(page);
  await ask(page, "Mude para esperar a confirmação");
  await openReview(page);
  await page.getByRole("button", { name: "Recusar" }).click();
  await expect(chat(page).getByText("Recusada")).toBeVisible();
  await expect(nodes(page)).toHaveCount(5);
  await expect(element(page, "Enviar confirmação")).toBeVisible();
});

test("mostra atividade logo, interrompe e explica falhas", async ({ page }) => {
  await ask(page, "Escreva muito");
  await expect(chat(page).getByText(/^(Pensando|Escrevendo)$/)).toBeVisible({ timeout: 1000 });
  await expect(chat(page).getByText("Uma resposta bem longa.")).toBeVisible();
  await chat(page).getByRole("button", { name: "Interromper" }).click();
  await expect(chat(page).getByText("Resposta interrompida.")).toBeVisible();
  await expect(chat(page).getByRole("button", { name: "Enviar" })).toBeVisible();

  // Dá para continuar logo depois.
  await ask(page, "Falhe");
  await expect(chat(page).getByRole("alert")).toContainText("Tente de novo", { timeout: 15_000 });
  await ask(page, "O que falta?");
  await expect(chat(page).getByText("não há como pedir outro link")).toBeVisible();
});

test("conversas antigas podem ser reabertas e excluídas", async ({ page }) => {
  await ask(page, "O que falta?");
  await expect(chat(page).getByText("esses dois ajustes?")).toBeVisible();
  await chat(page).getByRole("button", { name: "Nova conversa" }).click();
  await expect(chat(page).getByText("O que vamos desenhar?")).toBeVisible();
  await chat(page).getByRole("button", { name: "Conversas" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^O que falta\?/ }).click();
  await expect(chat(page).getByText("esses dois ajustes?")).toBeVisible();
  await chat(page).getByRole("button", { name: "Conversas" }).click();
  await page.getByRole("button", { name: "Excluir conversa: O que falta?" }).click();
  await expect(page.getByText("Nenhuma conversa ainda.")).toBeVisible();
});

test("guarda o contexto do projeto", async ({ page }) => {
  await page.getByRole("button", { name: "Adicionar item" }).click();
  await page.getByLabel("Tipo").selectOption({ label: "Decisão" });
  await page.getByRole("textbox", { name: "Texto" }).fill("Usar PostgreSQL");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("heading", { name: "Decisões" })).toBeVisible();
  await page.getByRole("button", { name: "Editar: Usar PostgreSQL" }).click();
  await page.getByRole("textbox", { name: "Texto" }).fill("Usar PostgreSQL 16");
  await page.getByRole("button", { name: "Salvar" }).click();
  await page.getByRole("button", { name: "Excluir: Usar PostgreSQL 16" }).click();
  await expect(page.getByRole("heading", { name: "Decisões" })).toBeHidden();
});

for (const theme of ["dark", "light"]) {
  test(`chat e revisão passam na verificação WCAG 2.1 AA, tema ${theme}`, async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "saria_theme", value: theme, url: baseURL }]);
    await page.reload();
    await expect(chat(page)).toBeVisible();
    await expectAccessible(page);
    await createSignUpFlow(page);
    await ask(page, "Mude para esperar a confirmação");
    await expect(chat(page).getByRole("link", { name: "Revisar proposta" })).toBeVisible();
    await expectAccessible(page);
    await openReview(page);
    await expect(element(page, "Confirmou em 24 h?")).toBeVisible();
    await expectAccessible(page);
    await page.setViewportSize({ width: 390, height: 800 });
    await expectAccessible(page);
  });
}

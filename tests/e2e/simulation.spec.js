import { expect, test } from "@playwright/test";
import { createDiagram, createProject, element, expectAccessible, saved, signUp } from "./helpers.js";

const panel = (page) => page.getByRole("complementary", { name: "Simulação" });
const node = (id, kind, label, x, y) => ({ op: "node.add", node: { id, kind: `flow.${kind}`, label, position: { x, y }, size: kind === "decision" ? { width: 200, height: 120 } : { width: 180, height: 72 } } });
const edge = (source, target, label = "") => ({ op: "edge.add", edge: { id: `${source}_${target}`, source, target, label } });

/** Desenha o fluxo pela API, porque o editor já tem os próprios testes. */
async function drawOrder(page) {
  await createDiagram(page, "Pedido", "Fluxograma");
  const [, project, diagram] = page.url().match(/projetos\/([^/]+)\/diagramas\/([^/?]+)/);
  const response = await page.request.post(`/api/projects/${project}/diagrams/${diagram}`, {
    data: {
      revision: 1,
      saveId: crypto.randomUUID(),
      operations: [
        node("inicio", "start", "Pedido recebido", 0, 0),
        node("alto", "decision", "Valor alto?", -10, 160),
        node("cobrar", "task", "Cobrar cartão", -140, 380),
        node("gerente", "end", "Aprovação do gerente", 200, 380),
        node("pago", "end", "Pedido pago", -140, 540),
        edge("inicio", "alto"), edge("alto", "gerente", "sim"), edge("alto", "cobrar", "não"), edge("cobrar", "pago"), edge("cobrar", "gerente", "erro"),
      ],
    },
  });
  expect(response.ok()).toBe(true);
  await page.reload();
  await expect(element(page, "Pedido pago")).toBeVisible();
}
const openRules = async (page, label) => {
  await element(page, label).click();
  await page.getByRole("button", { name: "Editar regras" }).click();
  return page.getByRole("dialog", { name: `Regras de ${label}` });
};

test.beforeEach(async ({ page }) => {
  await signUp(page, "Ana");
  await createProject(page, "Loja");
  await drawOrder(page);
});

test("define regras, simula, vê o motivo de cada passo e repete com uma falha", async ({ page }) => {
  // Sem regras, a decisão é ambígua, e a tela leva até o lugar de corrigir.
  await page.getByRole("button", { name: "Simular", exact: true }).click();
  await expect(panel(page)).toContainText("Valor alto? tem mais de um caminho sem condição");
  await expect(panel(page).getByRole("button", { name: "Iniciar simulação" })).toBeDisabled();
  await expectAccessible(page);
  await panel(page).getByRole("button", { name: "Editar regras do início" }).click();

  let dialog = page.getByRole("dialog", { name: "Regras de Pedido recebido" });
  await dialog.getByRole("button", { name: "Adicionar entrada" }).click();
  await dialog.getByLabel("Campo", { exact: true }).fill("pedido.valor");
  await dialog.getByLabel("Tipo", { exact: true }).selectOption("number");
  await dialog.getByRole("button", { name: "Adicionar validação" }).click();
  const validation = dialog.getByRole("group", { name: "Validação 1" });
  await validation.getByLabel("Campo", { exact: true }).fill("pedido.valor");
  await expect(validation.getByLabel("Tipo do valor")).toHaveValue("number");
  await validation.getByLabel("Comparação").selectOption("gt");
  await dialog.getByRole("button", { name: "Salvar regras" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Corrija os campos destacados.");
  await expectAccessible(page);
  await validation.getByLabel("Valor", { exact: true }).fill("0");
  await validation.getByLabel("Mensagem de erro").fill("O valor precisa ser maior que zero.");
  await dialog.getByRole("button", { name: "Salvar regras" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("complementary", { name: "Propriedades" })).toContainText("Confere se pedido.valor é maior que 0");

  dialog = await openRules(page, "Valor alto?");
  const high = dialog.getByRole("group", { name: "Caminho para Aprovação do gerente (sim)" });
  await high.getByLabel("Quando seguir").selectOption("condition");
  await high.getByLabel("Campo", { exact: true }).fill("pedido.valor");
  await high.getByLabel("Comparação").selectOption("gt");
  await high.getByLabel("Valor", { exact: true }).fill("1.000");
  await dialog.getByRole("button", { name: "Salvar regras" }).click();
  dialog = await openRules(page, "Cobrar cartão");
  await dialog.getByRole("group", { name: "Caminho para Aprovação do gerente (erro)" }).getByLabel("Quando seguir").selectOption("failure");
  await dialog.getByRole("button", { name: "Salvar regras" }).click();
  await saved(page);

  await page.getByRole("button", { name: "Simular", exact: true }).click();
  await panel(page).getByLabel("pedido.valor").fill("mil");
  await panel(page).getByRole("button", { name: "Iniciar simulação" }).click();
  await expect(panel(page)).toContainText("Informe um número");
  await panel(page).getByLabel("pedido.valor").fill("1.500,50");
  await panel(page).getByRole("button", { name: "Iniciar simulação" }).click();
  await expect(panel(page)).toContainText("Terminou em Aprovação do gerente.");
  await expect(page.locator("[data-mark=visited]")).toHaveCount(3);
  await panel(page).getByRole("button", { name: "Passo anterior" }).click();
  await expect(panel(page)).toContainText("Passo 2 de 3");
  await expect(panel(page)).toContainText("Seguiu para Aprovação do gerente porque pedido.valor (1.500,5) é maior que 1.000.");
  await expect(page.locator("[data-mark=visited]")).toHaveCount(2);
  await expectAccessible(page);

  // Recarregar mostra o mesmo resultado.
  await page.reload();
  await expect(panel(page)).toContainText("Terminou em Aprovação do gerente.");

  await panel(page).getByRole("button", { name: "Simular de novo" }).click();
  await expect(panel(page).getByLabel("pedido.valor")).toHaveValue("1500,5");
  await panel(page).getByLabel("pedido.valor").fill("80");
  await panel(page).getByText("Fazer etapas falharem").click();
  await panel(page).getByLabel("Cobrar cartão").check();
  await panel(page).getByRole("button", { name: "Salvar cenário" }).click();
  await panel(page).getByLabel("Nome do cenário").fill("Cartão recusado");
  await panel(page).getByRole("button", { name: "Salvar cenário" }).click();
  await expect(panel(page).getByLabel("Cenário", { exact: true })).toHaveValue("Cartão recusado");
  await panel(page).getByRole("button", { name: "Iniciar simulação" }).click();
  await expect(page.locator("[data-mark=failed]")).toHaveText(/Cobrar cartão/);
  await element(page, "Cobrar cartão").click();
  await expect(panel(page)).toContainText("Falhou e seguiu para Aprovação do gerente. Falha marcada para este teste.");

  await panel(page).getByRole("button", { name: "Histórico" }).click();
  await expect(panel(page).getByRole("listitem")).toHaveCount(2);
  await expect(panel(page).getByRole("listitem").first()).toContainText("Cartão recusado: chegou ao fim");
  await expectAccessible(page);
  await panel(page).getByRole("listitem").last().getByRole("button").click();
  await expect(panel(page)).toContainText("Terminou em Aprovação do gerente.");
  await expect(page.locator("[data-mark=failed]")).toHaveCount(0);
});

test("a falha sem caminho para e explica, e as regras podem ser desfeitas", async ({ page }) => {
  let dialog = await openRules(page, "Pedido recebido");
  await dialog.getByRole("button", { name: "Adicionar entrada" }).click();
  await dialog.getByLabel("Campo", { exact: true }).fill("pedido.valor");
  await dialog.getByLabel("Tipo", { exact: true }).selectOption("number");
  await dialog.getByRole("button", { name: "Salvar regras" }).click();
  dialog = await openRules(page, "Valor alto?");
  const high = dialog.getByRole("group", { name: "Caminho para Aprovação do gerente (sim)" });
  await high.getByLabel("Quando seguir").selectOption("condition");
  await high.getByLabel("Campo", { exact: true }).fill("pedido.valor");
  await high.getByLabel("Valor", { exact: true }).fill("10");
  await dialog.getByRole("button", { name: "Salvar regras" }).click();
  dialog = await openRules(page, "Cobrar cartão");
  await dialog.getByRole("group", { name: "Caminho para Aprovação do gerente (erro)" }).getByLabel("Quando seguir").selectOption("failure");
  await dialog.getByRole("button", { name: "Salvar regras" }).click();

  await page.getByRole("button", { name: "Simular", exact: true }).click();
  await panel(page).getByRole("button", { name: "Iniciar simulação" }).click();
  await expect(panel(page)).toContainText("Parou em uma falha");
  await expect(panel(page)).toContainText("pedido.valor está vazio");
  await page.keyboard.press("Delete");
  await panel(page).getByRole("button", { name: "Voltar ao editor" }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(5);

  await page.getByRole("button", { name: "Desfazer" }).click();
  await element(page, "Cobrar cartão").click();
  await expect(page.getByRole("complementary", { name: "Propriedades" })).toContainText("Sem regras");
});

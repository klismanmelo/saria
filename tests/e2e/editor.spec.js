import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { HEADER, addElement, createDiagram, createProject, dragBy, element, expectAccessible, pullFrom, saved, signUp } from "./helpers.js";

const inspector = (page) => page.getByRole("complementary", { name: "Propriedades" });
const edges = (page) => page.locator(".react-flow__edge");
const connectTo = async (page, target) => {
  await page.getByLabel("Conectar a").selectOption({ label: target });
  await page.getByRole("button", { name: "Conectar", exact: true }).click();
};
const centerOf = async (locator) => {
  const { x, y, width, height } = await locator.boundingBox();
  return { x: x + width / 2, y: y + height / 2 };
};

test.beforeEach(async ({ page }) => {
  await signUp(page, "Ana");
  await createProject(page, "Loja");
});

test("desenha um fluxo, desfaz, refaz e encontra tudo ao reabrir", async ({ page }) => {
  await createDiagram(page, "Compra", "Fluxograma");
  await addElement(page, "início", "Pedido");
  await dragBy(page, element(page, "Pedido"), 0, -200);
  await addElement(page, "decisão", "Tem estoque?");
  await pullFrom(page, element(page, "Pedido"), "bottom", await centerOf(element(page, "Tem estoque?")));
  await expect(edges(page)).toHaveCount(1);

  // Puxar para o vazio cria o próximo passo.
  const { x, y } = await centerOf(element(page, "Tem estoque?"));
  await pullFrom(page, element(page, "Tem estoque?"), "bottom", { x: x - 150, y: y + 160 });
  await expect(page.locator("textarea:focus")).toBeVisible();
  await page.keyboard.type("Cobrar");
  await page.keyboard.press("Enter");
  await expect(edges(page)).toHaveCount(2);

  await element(page, "Tem estoque?").click();
  await page.getByLabel("Rótulo da conexão com Cobrar").fill("sim");
  await page.getByLabel("Descrição").fill("Consulta o estoque central.");
  await page.getByRole("button", { name: "Organizar diagrama" }).click();
  await saved(page);

  await page.getByRole("button", { name: "Desfazer" }).click();
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.getByLabel("Descrição")).toHaveValue("");
  await page.getByRole("button", { name: "Refazer" }).click();
  await expect(page.getByLabel("Descrição")).toHaveValue("Consulta o estoque central.");
  await saved(page);

  await page.reload();
  await expect(page.locator(".react-flow__node")).toHaveCount(3);
  await expect(edges(page)).toHaveCount(2);
  await expect(page.locator(".react-flow__edgelabel-renderer")).toHaveText("sim");
  await element(page, "Tem estoque?").click();
  await expect(page.getByLabel("Descrição")).toHaveValue("Consulta o estoque central.");
});

test("sair logo depois de editar não perde a mudança", async ({ page }) => {
  await createDiagram(page, "Compra", "Fluxograma");
  await addElement(page, "tarefa", "Rápida");
  await page.getByRole("link", { name: "Loja" }).first().click();
  await expect(page.getByRole("heading", { name: "Diagramas" })).toBeVisible();
  await page.goBack();
  await expect(element(page, "Rápida")).toBeVisible();
  await addElement(page, "tarefa", "Outra");
  await saved(page);
});

test("agrupa, move o grupo com o conteúdo e tira um item de dentro", async ({ page }) => {
  await createDiagram(page, "Visão", "Arquitetura");
  await addElement(page, "serviço", "Pedidos");
  await dragBy(page, element(page, "Pedidos"), -200, 0);
  await addElement(page, "fila", "Eventos");
  await page.keyboard.press("ControlOrMeta+a");
  await expect(inspector(page)).toContainText("2 itens selecionados");
  await page.keyboard.press("ControlOrMeta+g");
  await expect(inspector(page)).toContainText("Fronteira");
  await page.keyboard.press("F2");
  await page.keyboard.type("Nuvem");
  await page.keyboard.press("Enter");

  const before = await centerOf(element(page, "Pedidos"));
  const group = await element(page, "Nuvem").boundingBox();
  await page.mouse.move(group.x + 100, group.y + 12);
  await page.mouse.down();
  await page.mouse.move(group.x + 100, group.y + 72, { steps: 6 });
  await page.mouse.up();
  const moved = (await element(page, "Nuvem").boundingBox()).y - group.y;
  expect(moved).toBeGreaterThanOrEqual(40);
  expect((await centerOf(element(page, "Pedidos"))).y - before.y).toBeCloseTo(moved, 0);

  await dragBy(page, element(page, "Eventos"), 0, 220);
  await page.locator(".react-flow__pane").click({ position: { x: 400, y: 10 } });
  const still = await centerOf(element(page, "Eventos"));
  await page.mouse.move(group.x + 100, group.y + 72);
  await page.mouse.down();
  await page.mouse.move(group.x + 100, group.y + 12, { steps: 6 });
  await page.mouse.up();
  expect(await centerOf(element(page, "Eventos"))).toEqual(still);
});

test("desenha e edita só com o teclado, e recusa conexão inválida", async ({ page }) => {
  await createDiagram(page, "Ideias", "Mapa mental");
  await page.locator("body").press("1");
  await expect(page.locator("textarea:focus")).toBeVisible();
  await page.keyboard.type("Loja");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.locator("textarea:focus")).toBeVisible();
  await page.keyboard.type("Pagamento");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(page.locator("textarea:focus")).toHaveValue("");
  await page.keyboard.type("Entrega");
  await page.keyboard.press("Enter");
  await expect(edges(page)).toHaveCount(2);

  await pullFrom(page, element(page, "Pagamento"), "right", await centerOf(element(page, "Entrega")));
  await expect(page.getByText("cada tópico vem de um só").first()).toBeVisible();
  await expect(edges(page)).toHaveCount(2);

  await element(page, "Entrega").click();
  const before = await centerOf(element(page, "Entrega"));
  await page.keyboard.press("ArrowDown");
  await expect.poll(async () => (await centerOf(element(page, "Entrega"))).y).toBeGreaterThan(before.y);
  await page.keyboard.press("Delete");
  await expect(page.locator(".react-flow__node")).toHaveCount(2);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator(".react-flow__node")).toHaveCount(3);

  await page.keyboard.press("Escape");
  await page.keyboard.press("f");
  await expect(page.getByRole("banner")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("banner")).toBeVisible();
});

test("sequência: a ordem define a posição", async ({ page }) => {
  await createDiagram(page, "Pagamento", "Sequência");
  await addElement(page, "pessoa", "Cliente");
  await addElement(page, "participante", "Servidor");
  const rename = (label) => inspector(page).getByLabel("Rótulo", { exact: true }).fill(label);
  await element(page, "Cliente").click(HEADER);
  await connectTo(page, "Servidor");
  await rename("Primeira");
  await element(page, "Servidor").click(HEADER);
  await connectTo(page, "Cliente");
  await rename("Segunda");

  const label = (text) => page.locator(".react-flow__edgelabel-renderer").getByText(text, { exact: true });
  const above = async (a, b) => (await label(a).boundingBox()).y < (await label(b).boundingBox()).y;
  expect(await above("Primeira", "Segunda")).toBe(true);
  await page.getByRole("button", { name: "Mover para cima" }).click();
  await expect.poll(() => above("Segunda", "Primeira")).toBe(true);
  await dragBy(page, label("Segunda"), 0, 70);
  await expect.poll(() => above("Primeira", "Segunda")).toBe(true);

  const cliente = page.locator(".react-flow__node").filter({ hasText: "Cliente" });
  const servidor = page.locator(".react-flow__node").filter({ hasText: "Servidor" });
  await cliente.click(HEADER);
  await page.getByRole("button", { name: "Mover para a direita" }).click();
  await expect.poll(async () => (await cliente.boundingBox()).x > (await servidor.boundingBox()).x).toBe(true);
  await saved(page);
});

test("conflito entre abas: guarda a versão local como cópia", async ({ page, context }) => {
  await createDiagram(page, "Compra", "Fluxograma");
  const other = await context.newPage();
  await other.goto(page.url());
  await addElement(other, "tarefa", "Da outra aba");
  await saved(other);
  await addElement(page, "tarefa", "Desta aba");
  await expect(page.getByRole("dialog", { name: "Este diagrama mudou em outro lugar" })).toBeVisible();
  await page.getByRole("button", { name: "Guardar minha versão como cópia" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Compra (cópia)" })).toBeVisible();
  await expect(element(page, "Desta aba")).toBeVisible();
  await expect(element(page, "Da outra aba")).toHaveCount(0);
});

test("sem conexão, avisa e salva quando ela volta", async ({ page, context }) => {
  await createDiagram(page, "Compra", "Fluxograma");
  await context.setOffline(true);
  await addElement(page, "tarefa", "Offline");
  await expect(page.getByText("Não salvo. Tentando de novo…")).toBeVisible();
  await context.setOffline(false);
  await saved(page);
  await page.reload();
  await expect(element(page, "Offline")).toBeVisible();
});

test("salva e restaura uma versão", async ({ page }) => {
  await createDiagram(page, "Compra", "Fluxograma");
  await addElement(page, "tarefa", "Original");
  await page.getByRole("button", { name: "Versões" }).click();
  await page.getByLabel("Nome da versão").fill("Antes");
  await page.getByRole("button", { name: "Salvar versão" }).click();
  await expect(page.getByRole("button", { name: /^Antes/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await element(page, "Original").click();
  await page.keyboard.press("Delete");
  await expect(page.locator(".react-flow__node")).toHaveCount(0);
  await page.getByRole("button", { name: "Versões" }).click();
  await page.getByRole("button", { name: /^Antes/ }).click();
  await expect(page.getByRole("img", { name: "Prévia da versão" })).toBeVisible();
  await page.getByRole("button", { name: "Restaurar esta versão" }).click();
  await expect(element(page, "Original")).toBeVisible();
});

test("exporta SVG com a fonte e PNG com o diagrama inteiro", async ({ page }) => {
  await createDiagram(page, "Visão geral", "Arquitetura");
  await addElement(page, "serviço", "Catálogo & busca");
  const download = async (format) => {
    await page.getByRole("button", { name: "Exportar" }).click();
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: `Imagem ${format}` }).click()]);
    return { name: file.suggestedFilename(), data: await readFile(await file.path()) };
  };
  const svg = await download("SVG");
  expect(svg.name).toBe("visao-geral.svg");
  const text = svg.data.toString("utf8");
  expect(text).toContain("Catálogo &#38; busca");
  expect(text).toContain("data:font/woff2;base64,");
  expect(text).not.toContain("foreignObject");
  const png = await download("PNG");
  expect(png.name).toBe("visao-geral.png");
  expect(png.data.subarray(1, 4).toString()).toBe("PNG");
  // Nó de 180 px, margem de 32 px de cada lado, escala 2.
  expect(png.data.readUInt32BE(16)).toBe((180 + 64) * 2);
});

test("navega para o diagrama relacionado e gerencia a lista", async ({ page }) => {
  const project = page.url();
  await createDiagram(page, "Detalhe", "Fluxograma");
  await page.goto(project);
  await createDiagram(page, "Geral", "Arquitetura");
  await addElement(page, "serviço", "Pedidos");
  await page.getByLabel("Diagrama relacionado").selectOption({ label: "Detalhe" });
  await saved(page);
  await page.getByRole("link", { name: "Abrir diagrama relacionado: Detalhe" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Detalhe" })).toBeVisible();

  await page.goto(project);
  const list = page.getByRole("region", { name: "Diagramas" });
  const choose = async (name, action) => {
    await list.getByRole("button", { name: `Opções do diagrama: ${name}`, exact: true }).click();
    await page.getByRole("menuitem", { name: action }).click();
  };
  await choose("Geral", "Duplicar");
  await expect(list.getByRole("link", { name: "Geral (cópia)" })).toBeVisible();
  await choose("Geral (cópia)", "Renomear");
  await page.getByRole("dialog").getByLabel("Nome").fill("Rascunho");
  await page.getByRole("button", { name: "Renomear" }).click();
  await expect(list.getByRole("link", { name: "Rascunho" })).toBeVisible();
  await choose("Rascunho", "Excluir diagrama");
  await page.getByRole("dialog").getByRole("button", { name: "Excluir diagrama" }).click();
  await expect(list.getByRole("link", { name: "Rascunho" })).toHaveCount(0);
});

for (const theme of ["dark", "light"]) {
  test(`editor passa na verificação WCAG 2.1 AA, tema ${theme}`, async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "saria_theme", value: theme, url: baseURL }]);
    await page.reload();
    await expectAccessible(page);
    await page.getByRole("button", { name: "Criar diagrama" }).click();
    await expectAccessible(page);
    await page.keyboard.press("Escape");
    await createDiagram(page, "Visão", "Arquitetura");
    await expectAccessible(page);
    await addElement(page, "serviço", "Pedidos");
    await dragBy(page, element(page, "Pedidos"), 0, -150);
    await addElement(page, "fila", "Eventos");
    await connectTo(page, "Pedidos");
    await page.getByLabel("Rótulo da conexão com Pedidos").fill("lê");
    await expectAccessible(page);
    await edges(page).focus();
    await page.keyboard.press("Enter");
    await expect(inspector(page)).toContainText("Conexão");
    await expectAccessible(page);
    await page.getByRole("button", { name: "Versões" }).click();
    await expect(page.getByText("Nenhuma versão ainda")).toBeVisible();
    await expectAccessible(page);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Atalhos" }).click();
    await expectAccessible(page);
    await page.keyboard.press("Escape");
    await saved(page);
    await page.goto(page.url().replace(/\/diagramas.*/, ""));
    await expectAccessible(page);
  });
}

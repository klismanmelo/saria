import { expect, test } from "@playwright/test";
import { createProject, expectAccessible, signUp } from "./helpers.js";

test("conecta o Claude, revisa a proposta dele e revoga a chave", async ({ page, request }) => {
  await signUp(page, "Ana");
  await createProject(page, "Loja");
  const project = page.url();
  const projectId = project.split("/").at(-1);

  await page.getByRole("button", { name: "Conta de Ana" }).click();
  await page.getByRole("menuitem", { name: "Conectar ao Claude" }).click();
  await expect(page.getByText("Nenhuma chave ainda")).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Criar chave" }).click();
  await page.getByRole("dialog").getByLabel("Nome").fill("Mac do escritório");
  await page.getByRole("dialog").getByRole("button", { name: "Criar chave" }).click();
  const key = await page.getByLabel("Chave de acesso", { exact: true }).inputValue();
  expect(key).toMatch(/^saria_/);
  await expectAccessible(page);
  // Esc não fecha: a chave não aparece de novo.
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Já copiei" }).click();
  await expect(page.getByText("Nunca usada")).toBeVisible();
  await expectAccessible(page);

  const send = (name, input) =>
    request.post("/api/mcp", {
      headers: { authorization: `Bearer ${key}`, accept: "application/json, text/event-stream" },
      data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: input } },
    });
  const node = (id, kind, label) => ({ id, kind, label, parent_id: "", props: [] });
  const response = await send("propose_new_diagram", {
    project_id: projectId,
    name: "Compra",
    type: "flowchart",
    summary: "Fluxo de compra com pagamento.",
    nodes: [node("a", "flow.start", "Início"), node("b", "flow.task", "Pagar"), node("c", "flow.end", "Fim")],
    edges: [["a", "b"], ["b", "c"]].map(([source, target]) => ({ source, target, label: "", props: [] })),
  });
  expect((await response.json()).result.isError).toBeUndefined();

  await page.goto(project);
  await expect(page.getByRole("heading", { name: "Propostas para revisar" })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("region", { name: "Propostas para revisar" }).getByRole("link", { name: "Compra" }).click();
  await page.getByRole("button", { name: "Aceitar tudo" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Compra" })).toBeVisible();
  await page.goto(project);
  await expect(page.getByRole("region", { name: "Diagramas" }).getByRole("link", { name: "Compra" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Propostas para revisar" })).toBeHidden();

  await page.goto("/conectar-claude");
  await expect(page.getByText("Último uso em")).toBeVisible();
  await page.getByRole("button", { name: "Revogar" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Revogar" }).click();
  await expect(page.getByText("Nenhuma chave ainda")).toBeVisible();
  expect((await send("list_projects", {})).status()).toBe(401);
});

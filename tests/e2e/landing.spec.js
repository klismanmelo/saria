import { expect, test } from "@playwright/test";
import { expectAccessible, signUp } from "./helpers.js";

test("visitante simula a compra na página inicial e segue para a entrada", async ({ page }) => {
  await page.goto("/");
  const demo = page.getByRole("region", { name: "Simulação de uma compra" });
  await expect(demo.getByRole("status")).toHaveText("Terminou em Pedir outro cartão.");
  await demo.getByLabel("Recusar o cartão").uncheck();
  await expect(demo.getByRole("status")).toHaveText("Terminou em Pedido pago.");
  // R$ 980 com R$ 20 de frete ainda fica no limite; R$ 990 passa.
  await demo.getByLabel("Valor do pedido").fill("980");
  await expect(demo.getByRole("status")).toHaveText("Terminou em Pedido pago.");
  await demo.getByLabel("Valor do pedido").fill("990");
  await expect(demo.getByRole("status")).toHaveText("Terminou em Aprovação do gerente.");
  await expect(demo.getByText("porque total (1.010) é maior que 1.000")).toBeVisible();

  await page.getByRole("tab", { name: "Mapa mental" }).click();
  await expect(page.getByRole("tabpanel")).toContainText("Cartão recusado");
  await page.getByRole("link", { name: "Desenhar meu primeiro fluxo" }).first().click();
  await expect(page).toHaveURL(/\/entrar$/);
});

test("quem já entrou volta aos projetos pela página inicial", async ({ page }) => {
  await signUp(page, "Ana");
  await page.goto("/");
  await page.getByRole("banner").getByRole("link", { name: "Abrir meus projetos" }).click();
  await expect(page).toHaveURL(/\/projetos$/);
});

for (const theme of ["dark", "light"]) {
  test(`página inicial passa na verificação WCAG 2.1 AA, tema ${theme}`, async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "saria_theme", value: theme, url: baseURL }]);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expectAccessible(page);
    // A página não rola para o lado em uma tela estreita.
    await page.setViewportSize({ width: 360, height: 780 });
    await expectAccessible(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });
}

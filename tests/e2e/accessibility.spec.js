import { test } from "@playwright/test";
import { createProject, expectAccessible, signUp } from "./helpers.js";

for (const theme of ["dark", "light"]) {
  test(`telas passam na verificação WCAG 2.1 AA, tema ${theme}`, async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "saria_theme", value: theme, url: baseURL }]);
    for (const path of ["/entrar", "/criar-conta", "/confirmar-email?error=TOKEN_EXPIRED", "/recuperar-senha", "/redefinir-senha", "/redefinir-senha?token=x"]) {
      await page.goto(path);
      await expectAccessible(page);
    }
    await signUp(page, "Ana");
    await expectAccessible(page);
    await page.getByRole("button", { name: "Criar projeto" }).click();
    await expectAccessible(page);
    await page.keyboard.press("Escape");
    await createProject(page, "Loja virtual", "Vender online.");
    await expectAccessible(page);
    const project = page.url();
    for (const path of [`${project}/configuracoes`, "/projetos", "/projetos?arquivados=1", "/design-system", "/nao-existe"]) {
      await page.goto(path);
      await expectAccessible(page);
    }
  });
}

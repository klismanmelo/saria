import { ESLint } from "eslint";
import { expect, test } from "vitest";

const eslint = new ESLint();

/**
 * Regras violadas por um arquivo imaginário no caminho dado.
 * @param {string} filePath @param {string} code
 */
async function rulesBrokenBy(filePath, code) {
  const [{ messages }] = await eslint.lintText(code, { filePath });
  return messages.map((message) => message.ruleId);
}

test.each(["react", "next/headers", "@prisma/client", "#src/lib/db.js", "#src/features/projects/service.js"])(
  "o domínio não pode importar %s",
  async (source) => {
    const rules = await rulesBrokenBy("src/domain/projects/exemplo.js", `import * as x from "${source}";\nexport default x;\n`);
    expect(rules).toContain("no-restricted-imports");
  },
);

test("o domínio pode importar Zod e o próprio domínio", async () => {
  const code = 'import { z } from "zod";\nimport { DomainError } from "#src/domain/errors.js";\nexport default [z, DomainError];\n';
  expect(await rulesBrokenBy("src/domain/projects/exemplo.js", code)).toEqual([]);
});

test.each([
  ["src/features/projects/service.js", "#src/lib/db.js"],
  ["src/features/projects/service.js", "#src/generated/prisma/client.ts"],
  ["src/features/projects/service.js", "#src/app/layout.jsx"],
  ["src/app/api/projects/route.js", "#src/lib/db.js"],
  ["src/components/ui/button.jsx", "#src/features/projects/service.js"],
  ["src/services/email/mailer.js", "#src/features/projects/service.js"],
])("%s não pode importar %s", async (filePath, source) => {
  const rules = await rulesBrokenBy(filePath, `import * as x from "${source}";\nexport default x;\n`);
  expect(rules).toContain("no-restricted-imports");
});

test("o repositório pode acessar o banco", async () => {
  const code = 'import { db } from "#src/lib/db.js";\nexport default db;\n';
  expect(await rulesBrokenBy("src/features/projects/repository.js", code)).toEqual([]);
});

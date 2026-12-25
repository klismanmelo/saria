import { describe, expect, test } from "vitest";
import { ACTIONS, ROLES, can } from "#src/domain/projects/permissions.js";
import {
  assertDeleteConfirmation,
  createProjectSchema,
  planProjectUpdate,
  updateProjectSchema,
} from "#src/domain/projects/project.js";
import { parseEnv } from "#src/lib/env.js";

describe("permissões", () => {
  test("cada papel tem exatamente as ações previstas", () => {
    const matrix = Object.fromEntries(ROLES.map((role) => [role, ACTIONS.filter((action) => can(role, action))]));
    const viewer = ["project.view", "diagram.export", "simulation.run"];
    const commenter = [...viewer, "comment.create", "suggestion.create", "ai.use"];
    const editor = [...commenter, "diagram.edit", "suggestion.review", "context.manage", "document.manage"];
    expect(matrix).toEqual({
      VIEWER: viewer,
      COMMENTER: commenter,
      EDITOR: editor,
      OWNER: [...editor, "project.update", "project.share", "project.delete"],
    });
  });

  test("nega papel e ação desconhecidos", () => {
    expect(can(/** @type {any} */ ("ADMIN"), "project.view")).toBe(false);
    expect(can("OWNER", /** @type {any} */ ("toString"))).toBe(false);
  });
});

describe("projeto", () => {
  const current = { name: "Loja", description: "", archivedAt: null };
  const now = new Date("2026-01-01T00:00:00Z");

  test("normaliza o nome", () => {
    expect(createProjectSchema.parse({ name: "  Minha \n loja " })).toEqual({ name: "Minha loja", description: "" });
  });

  test("exige ao menos uma mudança", () => {
    expect(updateProjectSchema.safeParse({}).success).toBe(false);
  });

  test("ignora campos sem mudança", () => {
    expect(planProjectUpdate(current, { name: "Loja", archived: false }, now)).toEqual({ changes: {}, events: [] });
  });

  test("descreve cada mudança", () => {
    const { changes, events } = planProjectUpdate(current, { name: "Loja 2", archived: true }, now);
    expect(changes).toEqual({ name: "Loja 2", archivedAt: now });
    expect(events).toEqual([
      { type: "project.renamed", data: { from: "Loja", to: "Loja 2" } },
      { type: "project.archived", data: {} },
    ]);
  });

  test("excluir exige o nome exato", () => {
    expect(() => assertDeleteConfirmation("Loja", "loja")).toThrow("PROJECT_CONFIRMATION_MISMATCH");
    expect(() => assertDeleteConfirmation("Loja", " Loja ")).not.toThrow();
  });
});

describe("configuração", () => {
  const valid = {
    DATABASE_URL: "postgresql://a:b@localhost/c",
    APP_URL: "http://localhost:3000/",
    BETTER_AUTH_SECRET: "x".repeat(32),
    SMTP_URL: "smtp://localhost:1025",
    EMAIL_FROM: "a@b.c",
  };

  test("aceita valores válidos e normaliza o endereço", () => {
    expect(parseEnv(valid)).toMatchObject({ APP_URL: "http://localhost:3000", AUTH_RATE_LIMIT: true });
  });

  test("na Vercel, usa o domínio de produção se APP_URL não foi definida", () => {
    const vercel = { ...valid, VERCEL_PROJECT_PRODUCTION_URL: "saria.vercel.app" };
    expect(parseEnv({ ...vercel, APP_URL: undefined }).APP_URL).toBe("https://saria.vercel.app");
    expect(parseEnv(vercel).APP_URL).toBe("http://localhost:3000");
  });

  test("aponta a variável sem mostrar o valor", () => {
    expect(() => parseEnv({ ...valid, BETTER_AUTH_SECRET: "segredo-curto" })).toThrow(/BETTER_AUTH_SECRET/);
    expect(() => parseEnv({ ...valid, BETTER_AUTH_SECRET: "segredo-curto" })).not.toThrow(/segredo-curto/);
  });

  test("não aceita caixa em memória em produção", () => {
    expect(() => parseEnv({ ...valid, NODE_ENV: "production", SMTP_URL: "memory:" })).toThrow(/SMTP_URL/);
  });
});

import next from "@next/eslint-plugin-next";
import hooks from "eslint-plugin-react-hooks";

// Os padrões usam "regex" porque em "group" um "#" inicial é lido como comentário.
/** @param {string[]} files @param {{regex: string, message: string}[]} patterns */
const limit = (files, patterns) => ({
  files,
  rules: { "no-restricted-imports": ["error", { patterns }] },
});

const prismaAndAi = {
  regex: "^(@prisma/|@anthropic-ai/|#src/generated/|#src/lib/db\\.js$)",
  message: "Use um serviço da feature. Só repositórios e a camada lib falam com o banco.",
};

export default [
  { ignores: [".next/**", "src/generated/**", "playwright-report/**", "test-results/**", "next-env.d.ts"] },
  {
    files: ["**/*.{js,jsx}"],
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { "@next/next": next, "react-hooks": hooks },
    rules: {
      ...next.configs.recommended.rules,
      ...next.configs["core-web-vitals"].rules,
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
      "no-var": "error",
      "prefer-const": "error",
      eqeqeq: "error",
    },
  },
  limit(["src/domain/**/*.js"], [
    {
      // Permite só caminhos relativos, o próprio domínio e Zod.
      regex: "^(?!zod$|\\.{1,2}/|#src/domain/)",
      message: "O domínio é JavaScript puro: só importa o próprio domínio e Zod.",
    },
    { regex: "^\\.\\./\\.\\./", message: "O domínio não importa nada de fora dele." },
  ]),
  limit(["src/services/**/*.js"], [
    { regex: "^#src/(features|app)/", message: "Serviços não conhecem features nem rotas." },
  ]),
  limit(["src/components/**/*.{js,jsx}"], [
    { regex: "^#src/(features|app)/", message: "Componentes base não conhecem features." },
    prismaAndAi,
  ]),
  limit(["src/app/**/*.{js,jsx}"], [prismaAndAi]),
  {
    ...limit(["src/features/**/*.{js,jsx}"], [
      { regex: "^#src/app/", message: "Features não importam rotas." },
      prismaAndAi,
    ]),
    ignores: ["src/features/**/repository.js"],
  },
];

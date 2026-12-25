# SArIA

Software, Architecture, IA: plataforma para projetar, compreender, documentar e simular sistemas.

Hoje o projeto está na Fase 2: contas, projetos, permissões e o editor visual, com fluxograma, arquitetura, infraestrutura, mapa mental e sequência. A IA, os documentos e a simulação chegam nas próximas fases. O [planejamento completo](https://claude.ai/artifact/KF6UusFR451mZ2d8i6EL4E) fica no documento da Fase 0, e as escolhas técnicas em [docs/decisoes](docs/decisoes/README.md).

## Instalar e abrir

Você precisa do Node.js 24 e do Docker aberto.

```sh
npm ci
cp .env.example .env
docker compose up -d --wait
npm run db:deploy
```

Gere um segredo com `openssl rand -base64 32` e cole em `BETTER_AUTH_SECRET`, no arquivo `.env`. Depois:

```sh
npm run dev
```

Abra <http://localhost:3000> e crie uma conta. As mensagens de confirmação e de recuperação de senha não saem do computador: elas aparecem em <http://localhost:8025>.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Abre a aplicação em desenvolvimento |
| `npm run build` e `npm start` | Compila e abre a versão de produção |
| `npm run check` | Lint, verificação de tipos e testes de unidade e integração |
| `npm run test:e2e` | Testes no navegador, contra a versão compilada |
| `npm run db:migrate` | Cria uma migração depois de mudar `prisma/schema.prisma` |
| `npm run db:deploy` | Aplica as migrações pendentes |

Os testes precisam do `docker compose` em execução e usam bancos próprios (`saria_test` e `saria_e2e`), que são criados sozinhos. Antes do primeiro teste no navegador, rode `npx playwright install chromium`. Antes de cada `test:e2e`, rode `npm run build`.

## Organização

| Pasta | Responsabilidade |
| --- | --- |
| `src/domain` | Regras puras: só importa o próprio domínio e Zod |
| `src/features` | Casos de uso e telas de cada área. Só `repository.js` fala com o banco |
| `src/services` | Integrações externas, como e-mail |
| `src/components/ui` | Componentes base, sem regra de negócio |
| `src/lib` | Banco, autenticação, ambiente e utilitários |
| `src/app` | Rotas e páginas do Next.js, sem regra de negócio |
| `src/messages` | Textos da interface |

O ESLint reprova importações que atravessam esses limites, e `tests/unit/architecture.test.js` confere se a regra continua valendo. Os componentes podem ser vistos em `/design-system`, com a sessão aberta.

### Editor de diagramas

O diagrama é um modelo, e toda mudança é uma lista de operações validadas (`src/domain/diagrams/operations.js`). A tela, o desfazer, o salvamento e o servidor usam as mesmas operações.

| Arquivo | Responsabilidade |
| --- | --- |
| `src/domain/diagrams/types.js` | Registro dos tipos. Um tipo novo começa aqui, com os textos em `src/messages` |
| `src/domain/diagrams/rules.js` | O que torna um diagrama válido |
| `src/domain/diagrams/geometry.js` e `sequence.js` | Formas, rotas e posições, usadas pela tela e pela exportação |
| `src/features/diagrams/editor` | Tela, estado, comandos e salvamento automático |
| `src/features/diagrams/svg.js` | Desenho exportado em SVG, base do PNG |

## Colocar em produção

A hospedagem é assunto da Fase 7. Até lá, vale saber que a aplicação exige um SMTP real em `SMTP_URL`, `APP_URL` com o endereço público em HTTPS e `AUTH_RATE_LIMIT=true`. O limite de tentativas usa o IP em `x-forwarded-for`, então o proxy precisa sobrescrever esse cabeçalho.

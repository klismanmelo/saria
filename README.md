# SArIA

Software, Architecture, IA: plataforma para projetar, compreender, documentar e simular sistemas.

Hoje o projeto está na Fase 5: contas, projetos, permissões, o editor visual (fluxograma, arquitetura, infraestrutura, mapa mental e sequência), a IA, que conversa sobre o projeto e propõe diagramas e mudanças, os documentos, que a IA consulta e cita, e a simulação de fluxogramas. O [planejamento completo](https://claude.ai/artifact/KF6UusFR451mZ2d8i6EL4E) fica no documento da Fase 0, e as escolhas técnicas em [docs/decisoes](docs/decisoes/README.md).

## Instalar e abrir

Você precisa do Node.js 24 e do Docker aberto.

```sh
npm ci
cp .env.example .env
docker compose up -d --wait
npm run db:deploy
```

Preencha o `.env`:

1. Gere um segredo com `openssl rand -base64 32` e cole em `BETTER_AUTH_SECRET`.
2. No painel do AuthFlux, crie uma aplicação com o endereço de retorno `http://localhost:3000/api/auth/callback/authflux`. Cole o Client ID em `AUTHFLUX_CLIENT_ID` e o Client Secret em `AUTHFLUX_CLIENT_SECRET`.

Depois:

```sh
npm run dev
```

Abra <http://localhost:3000> e entre pelo AuthFlux, onde também se cria a conta. Quem já tinha conta na SArIA mantém os projetos se entrar com o mesmo e-mail pelo Google ou GitHub, porque o AuthFlux só confirma o e-mail nesses casos.

Se outro projeto já usa a porta 5432, troque `POSTGRES_PORT` no `.env`, junto com o endereço em `DATABASE_URL`.

### Ligar a IA

Sem chave, tudo funciona menos o chat. Para ligar, crie uma chave em <https://platform.claude.com>, cole em `ANTHROPIC_API_KEY`, no `.env`, e abra a aplicação de novo. A chave fica só no servidor, e o uso é cobrado na conta dona dela.

- `AI_MODEL` escolhe o modelo. O padrão, `claude-opus-5-6`, exige que a organização aceite a retenção de dados por 30 dias na Anthropic.
- `AI_LIMIT_USER_USD` e `AI_LIMIT_PROJECT_USD` limitam o gasto em 24 horas, por pessoa e por projeto.

Para medir a qualidade e o custo com 30 pedidos reais, rode `npm run ai:eval`, que mostra a estimativa sem gastar, e depois `npm run ai:eval -- --run`. O relatório fica em `avaliacao-ia/`, fora do git.

### Usar pelo Claude da sua assinatura

Funciona sem crédito de API: a conversa acontece no Claude, que lê os projetos e envia propostas para revisar na SArIA. O chat dentro da SArIA continua dependendo de `ANTHROPIC_API_KEY`.

1. Com a SArIA aberta, vá ao menu da sua conta, escolha **Conectar ao Claude** e crie uma chave.
2. Em outra janela do Terminal, nesta pasta, rode `npm run claude:install` e cole a chave.
3. Feche o app do Claude por completo e abra de novo.

O instalador guarda uma cópia da configuração anterior em `claude_desktop_config.json.antes-da-saria`. A chave fica nesse arquivo de configuração, no seu computador, e pode ser revogada na mesma página. A SArIA precisa estar aberta enquanto o Claude a usa.

No Claude Code, a página mostra o comando pronto. O claude.ai no navegador só alcança servidores públicos, então depende da hospedagem (Fase 7).

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Abre a aplicação em desenvolvimento |
| `npm run build` e `npm start` | Compila e abre a versão de produção |
| `npm run check` | Lint, verificação de tipos e testes de unidade e integração |
| `npm run test:e2e` | Testes no navegador, contra a versão compilada |
| `npm run ai:eval` | Avalia a IA com pedidos reais. Só cobra com `-- --run` |
| `npm run claude:install` | Conecta o app do Claude deste computador à SArIA |
| `npm run db:migrate` | Cria uma migração depois de mudar `prisma/schema.prisma` |
| `npm run db:deploy` | Aplica as migrações pendentes |

Os testes precisam do `docker compose` em execução e usam bancos próprios (`saria_test` e `saria_e2e`), que são criados sozinhos. Antes do primeiro teste no navegador, rode `npx playwright install chromium`. Antes de cada `test:e2e`, rode `npm run build`.

## Organização

| Pasta | Responsabilidade |
| --- | --- |
| `src/domain` | Regras puras: só importa o próprio domínio e Zod |
| `src/features` | Casos de uso e telas de cada área. Só `repository.js` fala com o banco |
| `src/services` | Integrações externas, como a API da Anthropic |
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

### IA

A IA nunca grava no banco. Ela lê e propõe por ferramentas, o servidor valida a proposta com as regras do editor, e só a decisão de uma pessoa muda o diagrama.

| Arquivo | Responsabilidade |
| --- | --- |
| `src/features/ai/prompt.js` | Instruções, ferramentas e o que é enviado ao modelo |
| `src/features/ai/service.js` | Conversa, correção de propostas inválidas, limites e custo |
| `src/features/ai/mcp-server.js` | Ferramentas que o Claude de cada pessoa enxerga por MCP |
| `src/features/ai/mcp-service.js` | Execução dessas ferramentas, atrás de `POST /api/mcp` |
| `src/features/access-keys` | Chaves de acesso e a página Conectar ao Claude |
| `scripts/claude-bridge.js` | Programa que o app do Claude abre e que repassa os pedidos à SArIA |
| `src/services/ai` | Único lugar que conhece o SDK, os preços e os limites de uma resposta |
| `src/domain/diagrams/proposal.js` | Formato da proposta e a conversão para operações |
| `src/features/diagrams/plan.js` | Lugar de cada elemento novo. A prévia e o servidor usam o mesmo cálculo |
| `src/features/diagrams/review` | Revisão no desenho, item por item |

### Documentos

O arquivo é guardado no PostgreSQL. Depois da resposta ao envio, o texto é extraído e dividido em trechos, que servem à leitura, à busca e às citações.

| Arquivo | Responsabilidade |
| --- | --- |
| `src/domain/documents/split.js` | Divisão em trechos, sem misturar páginas nem seções |
| `src/domain/documents/document.js` | Tipos aceitos, limites e formato das referências |
| `src/services/document-processing` | Extração do texto. O PDF é lido em um processo separado |
| `src/features/documents/service.js` | Envio, processamento e `searchProjectKnowledge`, a busca usada pela tela, pelo chat e pelo MCP |

Os testes da IA usam um servidor local no lugar da API (`tests/support/fake-anthropic.js`): não precisam de chave e não medem a qualidade das respostas.

### Simulação

Um fluxograma recebe regras: o que o início pede, o que cada etapa confere e produz, e quando seguir por cada caminho. O motor percorre o fluxo com essas regras e registra o que cada passo recebeu, produziu e por que seguiu. Ele não executa código: só conhece uma lista fechada de comparações e cálculos. A IA pode propor regras e explicar um resultado, mas não decide nenhum passo.

| Arquivo | Responsabilidade |
| --- | --- |
| `src/domain/simulation/schema.js` | Formato das regras, com as comparações e os cálculos que existem |
| `src/domain/simulation/engine.js` | Motor. A mesma entrada dá sempre o mesmo resultado |
| `src/domain/simulation/flow.js` | Problemas que impedem ou atrapalham a simulação |
| `src/domain/simulation/contract.js` | Forma escrita das regras, usada pelo formulário e pela IA |
| `src/features/simulation/explain.js` | Regras, motivos e falhas em português, iguais na tela e para a IA |
| `src/features/simulation/service.js` | Execução no servidor, histórico e cenários |

## Colocar em produção

A SArIA é publicada na Vercel, com o PostgreSQL no Neon. Cada mudança na `main` aplica as migrações e publica a nova versão. As outras branches não são publicadas.

| Variável na Vercel | Valor |
| --- | --- |
| `DATABASE_URL` e `DATABASE_URL_UNPOOLED` | Criadas pela integração do Neon |
| `BETTER_AUTH_SECRET` | Gere com `openssl rand -base64 32`. Não reaproveite o do seu computador |
| `AUTHFLUX_URL` | Endereço do AuthFlux, como `https://authflux.vercel.app` |
| `AUTHFLUX_CLIENT_ID` e `AUTHFLUX_CLIENT_SECRET` | Da aplicação criada no painel do AuthFlux, com o retorno `https://<endereço da SArIA>/api/auth/callback/authflux` |
| `ANTHROPIC_API_KEY` | Opcional. Liga o chat |
| `APP_URL` | Só com domínio próprio. Sem ela, vale o endereço de produção da Vercel |

Em outro servidor, `APP_URL` é obrigatória e o proxy precisa sobrescrever o cabeçalho `x-forwarded-for`, usado no limite de tentativas.

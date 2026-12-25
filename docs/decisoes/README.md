# Decisões técnicas

Cada item registra o que foi decidido, por quê e quando rever.

## 1. JavaScript com JSDoc verificado

O código é JavaScript, e o TypeScript só confere os comentários JSDoc (`npm run typecheck`). Erros de contrato aparecem antes de rodar, sem mudar a linguagem do projeto. Os componentes `.jsx` só são conferidos quando um arquivo `.js` os importa.

## 2. Prisma 7, com versão fixa

O Better Auth ainda não suporta o Prisma 8. Por isso `prisma`, `@prisma/client` e `@prisma/adapter-pg` ficam na mesma versão 7. Rever quando o Better Auth anunciar suporte.

O `npm audit` acusa quatro alertas altos na ferramenta de linha de comando do Prisma, que não atende usuários. `npm audit fix --force` troca a versão e quebra o projeto. Rever a cada fase.

## 3. Better Auth para contas e sessões

As sessões ficam no banco e podem ser revogadas: trocar a senha encerra todas. O cadastro com um e-mail já usado responde igual a um novo, para não revelar quem tem conta.

## 4. Permissão no servidor e 404 para quem não participa

Toda rota de projeto recebe quem pede e confere o papel no serviço. Quem não é membro recebe 404, e não 403, para não descobrir que o projeto existe. Um membro sem o papel necessário recebe 403.

## 5. Limites entre camadas no ESLint

As regras usam `regex`, e não `group`: em `group`, um padrão iniciado por `#` é lido como comentário e a regra deixa de valer sem aviso. Os testes de arquitetura cobrem cada limite.

## 6. ESLint 10 com os plugins diretamente

O `eslint-config-next` traz plugins que ainda não declaram suporte ao ESLint 10, e o 9 saiu de suporte. O projeto usa `@next/eslint-plugin-next` e `eslint-plugin-react-hooks` sem o pacote intermediário.

## 7. Importações por `#src/`

É o recurso nativo do Node.js (`imports` no `package.json`), então Next.js, Vitest e scripts resolvem o mesmo caminho sem configuração extra.

## 8. Formulários com `method="post"`

O envio normal é feito por JavaScript. Se a pessoa enviar antes de ele carregar, o navegador faria um GET e colocaria a senha no endereço da página. Com `post`, isso não acontece.

## 9. O diagrama é um modelo, alterado por operações

`applyOperations` devolve o novo diagrama e as operações que o desfazem. Ou a lista inteira vale, ou nada muda. O servidor não aceita um diagrama pronto para gravar: recebe as operações, refaz a mudança sobre o que está guardado e valida o resultado. A IA da Fase 3 usará o mesmo caminho.

O campo `behavior`, previsto no planejamento para a simulação, entra só na Fase 5, com uma nova `schemaVersion`.

## 10. Gravação com revisão e tentativa identificada

Cada gravação informa a revisão lida. Se ela mudou, a resposta é 409 e a pessoa escolhe entre recarregar e guardar a própria versão como cópia. Cada tentativa leva um `saveId`: se a resposta se perder na rede, repetir não aplica a mudança duas vezes.

Uma versão automática é guardada no máximo a cada 10 minutos de edição, e ficam as 50 mais recentes. As salvas pela pessoa não são apagadas.

## 11. React Flow só desenha e captura gestos

Ele não guarda o estado. O editor converte o modelo para os elementos dele e reaproveita o que não mudou. As conexões escolhem o lado de saída pela posição dos nós, então não há ponto de conexão para manter.

Medição em 25/12/2026, na versão compilada, em Chrome sem placa de vídeo: com 300 nós e 390 conexões, arrastar, mover a tela e aproximar ficaram em 60 quadros por segundo (95% dos quadros em até 17 ms). Com 1000 nós, que é o limite, 95% dos quadros ficaram em até 33 ms ao arrastar e 50 ms ao mover a tela.

## 12. SVG próprio na exportação

O arquivo sai do modelo, só com formas e texto, e abre em ferramentas de desenho. A tela usa as mesmas funções de forma e rota. A fonte vai embutida para o PNG e o SVG ficarem iguais em qualquer computador.

## 13. Edição simultânea com Yjs é viável

Protótipo descartável com Yjs 13.6: em 400 rodadas, duas cópias receberam 10 operações cada, sem se falar, e depois se juntaram. As 400 terminaram iguais nos dois lados. Em 122, a junção deixou uma conexão ou um grupo apontando para algo que o outro lado apagou. Um reparo igual para todos (soltar o nó do grupo que sumiu e remover a conexão sem ponta) tornou as 400 válidas.

Para a Fase 6: as operações servem como estão, mas toda junção precisa passar por esse reparo. O protótipo cobriu diagramas de arquitetura. No mapa mental, falta decidir o que fazer quando os dois lados dão origens diferentes ao mesmo tópico.

## 14. Na sequência, a ordem define a posição

As mensagens guardam um número de ordem. Mover uma mensagem usa um valor entre as vizinhas, então só ela muda, o que evita conflito na edição simultânea.

## 15. A IA propõe por listas, sem campos opcionais

O modo estrito da API garante o formato, mas recusa esquemas complexos e objetos de chaves livres. Por isso a proposta é feita de listas (criar, alterar, remover), as propriedades são pares de chave e valor, e texto vazio quer dizer "nenhum". O modelo não informa posições: a SArIA calcula o lugar.

Formato certo não quer dizer diagrama válido. O servidor converte para operações e aplica as regras do editor. Se algo falha, o erro volta ao modelo para ele corrigir, em até seis chamadas por resposta. Uma resposta cortada ou recusada nunca vira proposta.

## 16. A prévia e o servidor fazem o mesmo cálculo

`planProposal` roda no navegador para a prévia e no servidor ao aceitar, então a pessoa recebe o que viu. O navegador envia só quais itens aceitou e a revisão que estava na tela. Se o diagrama mudou, a resposta é 409. Antes de aplicar, o servidor guarda uma versão, e no editor aceitar também pode ser desfeito.

## 17. O histórico da conversa só cresce

A API recusa uma conversa em que mensagens antigas foram editadas, e o cache depende de o início não mudar. Por isso as instruções são fixas, e o contexto e o diagrama vão junto do pedido, só quando mudaram. Se as instruções ou o modelo mudarem, o raciocínio guardado das respostas antigas é descartado e o texto fica.

Respostas que falharam saem do que a IA lê. As interrompidas ficam, com um aviso, para a pessoa poder corrigir o rumo.

## 18. O custo é reservado antes de cada chamada

Cada chamada registra uma estimativa, sob uma trava por pessoa e por projeto, e depois troca pelo consumo real. Assim, pedidos simultâneos não passam juntos pela mesma folga. Uma chamada interrompida mantém a estimativa, porque a API cobra o que já gerou sem informar quanto. Os preços ficam em `src/services/ai/config.js` e precisam ser revistos quando a Anthropic mudar a tabela.

## 19. Conversas são de quem as começou

Outros membros do projeto não veem a conversa, só as propostas que recebem o link para revisar. As propostas que chegam por MCP não têm conversa na SArIA, então aparecem na página do projeto para todos os membros. O contexto do projeto é de todos. À Anthropic vão o contexto, os nomes dos diagramas e o conteúdo dos que entram na resposta. Nome e e-mail da pessoa não vão.

## 20. Recusa do modelo é mostrada, sem trocar de modelo

A API permite repetir em outro modelo um pedido recusado. A SArIA mostra a recusa, porque trocar em silêncio mudaria a qualidade e o custo sem a pessoa saber.

## 21. O Claude de cada pessoa se conecta por MCP

Uma assinatura do Claude não paga chamadas de API, então ela não alimenta o chat da SArIA. O caminho é o inverso: o Claude da pessoa usa a SArIA como ferramenta. As ferramentas leem e propõem, com a mesma validação e a mesma revisão do chat. Nenhuma altera um diagrama. O custo fica na assinatura, por isso os limites de gasto da SArIA não se aplicam.

O endpoint `POST /api/mcp` não guarda sessão. O app do Claude no computador só abre programas locais, então `scripts/claude-bridge.js` repassa os pedidos a esse endpoint. Regras, permissões e banco continuam em um lugar só.

O conteúdo lido pelas ferramentas vai para a conta do Claude da pessoa e segue as regras de privacidade dessa conta.

## 22. Chave de acesso separada da sessão

A chave vale só no MCP e com as permissões atuais da pessoa em cada projeto. São 256 bits aleatórios, mostrados uma vez e guardados como SHA-256: um hash lento protege senhas fracas, o que não é o caso. A pessoa pode revogar a qualquer momento.

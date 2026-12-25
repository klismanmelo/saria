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

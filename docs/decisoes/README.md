# Decisões técnicas

Cada item registra o que foi decidido, por quê e quando rever.

## 1. JavaScript com JSDoc verificado

O código é JavaScript, e o TypeScript só confere os comentários JSDoc (`npm run typecheck`). Erros de contrato aparecem antes de rodar, sem mudar a linguagem do projeto. Os componentes `.jsx` só são conferidos quando um arquivo `.js` os importa.

## 2. Prisma 7, com versão fixa

O Better Auth ainda não suporta o Prisma 8. Por isso `prisma`, `@prisma/client` e `@prisma/adapter-pg` ficam na mesma versão 7. Rever quando o Better Auth anunciar suporte.

O `npm audit` acusa quatro alertas altos na ferramenta de linha de comando do Prisma, que não atende usuários. `npm audit fix --force` troca a versão e quebra o projeto. Rever a cada fase.

## 3. Better Auth para as sessões

As sessões ficam no banco e podem ser encerradas pelo servidor. A entrada é pelo AuthFlux (decisão 28).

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

## 23. Documentos processados no próprio servidor, sem fila

O planejamento previa um processo separado com pg-boss. A SArIA extrai o texto logo depois de responder ao envio, um PDF por vez, e a tela mostra o andamento. É menos um programa para abrir e operar. Se o servidor cair no meio, o documento aparece como interrompido depois de 10 minutos e a pessoa tenta de novo. A fila volta a fazer sentido com vários servidores ou volume alto, e troca só quem chama `processDocument`.

O PDF vem de fora, então é lido em um processo filho sem variáveis de ambiente, com leitura restrita ao próprio código, 512 MB de memória e um minuto de prazo. Um arquivo malicioso derruba só esse processo. O bloqueio de rede não está incluído, porque o Node.js 24 não o oferece.

## 24. Arquivo original no PostgreSQL

Fica em uma tabela separada, com até 4 MB por arquivo e 50 documentos por projeto. O backup é um só, excluir o projeto apaga tudo e não há serviço de arquivos para configurar. Se o volume crescer, só `repository.js` muda.

## 25. Busca textual em português, sem embeddings

Um trecho serve se tiver qualquer palavra do pedido, e os que cobrem mais palavras vêm antes, porque as pessoas e a IA perguntam com frases inteiras. O índice guarda as palavras com e sem acento. Sinônimos não são encontrados: a IA é instruída a tentar outros termos. Embeddings entram atrás de `searchProjectKnowledge` se perguntas reais falharem.

## 26. Citações conferidas pelo servidor

A IA cita com uma referência curta, e o servidor só transforma em link as que existem no projeto. Isso garante que o trecho existe, não que ele sustenta a afirmação: por isso o link abre o trecho original. As referências são resolvidas ao abrir a conversa, então um documento excluído aparece como fonte indisponível.

## 27. Publicação na Vercel, com PostgreSQL no Neon

Só a `main` é publicada: as outras branches usariam o mesmo banco. As migrações rodam antes do build, então cada uma precisa funcionar também com a versão anterior do código, que segue no ar até o build terminar. Funções e banco ficam em São Paulo.

A Vercel recusa pedidos acima de 4,5 MB, por isso cada documento tem até 4 MB. Para aceitar arquivos maiores, o navegador teria que enviá-los direto a um serviço de arquivos. A fila de um PDF por vez vale em cada instância do servidor, e não no conjunto.

## 28. Entrada só pelo AuthFlux

O AuthFlux cuida de senha, cadastro e login social, por OAuth 2.0 com PKCE. A SArIA não guarda senhas nem envia e-mails.

Uma conta que já existia só é ligada quando o AuthFlux informa que o e-mail foi confirmado. Sem isso, bastaria cadastrar o e-mail de outra pessoa para abrir os projetos dela. Quando alguém confirma o e-mail de uma conta criada sem confirmação, as sessões e chaves anteriores caem.

O token do AuthFlux vale até 15 minutos. Quando ele vence, o próximo pedido o renova, e a recusa encerra as sessões e bloqueia as chaves do Claude. Assim, um bloqueio no AuthFlux leva até 15 minutos para valer aqui. A renovação também vence depois de um período sem uso, definido no AuthFlux: aí basta entrar de novo, e as chaves voltam a funcionar.

Se o AuthFlux estiver fora do ar, quem já entrou continua e a SArIA tenta renovar a cada minuto. A alternativa, encerrar todos os acessos, faria uma falha curta interromper o trabalho de todos. Nesse período ninguém novo entra e um bloqueio não tem efeito.

## 29. Simulação por regras escritas como dados

Uma regra é um campo, uma comparação e um valor, escolhidos de uma lista fechada. Não há fórmulas digitadas nem código, então nada do que a pessoa escreve é executado. O motor é uma função pura, sem relógio, sorteio ou rede, e para em 1.000 passos. Um valor vazio ou de outro tipo não é convertido em silêncio: o passo falha e diz por quê.

Ficam de fora caminhos paralelos, tempo, probabilidade, chamadas a sistemas reais e a execução de um diagrama dentro de outro.

## 30. A condição mora na conexão

O planejamento guardava as condições na etapa. Elas ficaram na conexão, porque assim acompanham o caminho quando ele é religado, copiado ou removido, e o desfazer, as versões e as propostas da IA já funcionam. A pessoa edita tudo em um lugar só, nas regras da etapa.

## 31. O servidor simula e guarda uma cópia do fluxo

A execução usa o fluxo salvo e registra uma cópia dele, para que um resultado antigo continue explicável depois de o desenho mudar. Ficam as 50 execuções mais recentes por diagrama e até 30 cenários.

## 32. A IA propõe regras, e o motor decide

As regras da IA passam pela mesma revisão, item por item. Para falar de um resultado, ela precisa simular ou ler uma simulação feita. A ferramenta de propor regras não usa o modo estrito da API, que limita a complexidade somada dos formatos: o servidor confere e devolve os erros para ela corrigir.

## 33. A página inicial usa o motor e as formas do produto

O endereço `/` apresenta a SArIA a quem ainda não entrou, e quem já entrou vê o atalho para os projetos. A simulação dela roda no navegador com o mesmo motor do servidor, e os desenhos usam as mesmas formas e rotas do editor, para a página não prometer algo diferente do produto. Os exemplos ficam em `src/features/landing/examples.js`.

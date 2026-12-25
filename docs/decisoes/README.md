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

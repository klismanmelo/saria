-- A entrada passa a ser pelo AuthFlux. Contas que nunca confirmaram o e-mail
-- nunca entraram, então não têm projetos, e impediriam o dono do e-mail de entrar.
DELETE FROM "user" WHERE NOT "emailVerified";

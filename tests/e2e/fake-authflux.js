import { startFakeAuthFlux } from "../support/fake-authflux.js";

await startFakeAuthFlux(Number(process.env.FAKE_AUTHFLUX_PORT));
// O servidor dos testes de integração não segura o processo. Aqui ele precisa ficar aberto.
setInterval(() => {}, 60_000);

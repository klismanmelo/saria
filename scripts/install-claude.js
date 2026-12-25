/**
 * Conecta o app do Claude deste computador à SArIA: confere a chave e acrescenta
 * a SArIA à configuração do app, sem mexer no resto dela.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

/** @param {string} message @returns {never} */
function stop(message) {
  console.error(message);
  process.exit(1);
}

const folders = {
  darwin: join(homedir(), "Library", "Application Support", "Claude"),
  win32: join(process.env.APPDATA ?? homedir(), "Claude"),
};
const folder = process.env.CLAUDE_CONFIG_FOLDER ?? folders[/** @type {keyof typeof folders} */ (process.platform)];
if (!folder) stop("O app do Claude só existe para Mac e Windows. Veja no README como conectar o Claude Code.");

const envFile = fileURLToPath(new URL("../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const url = new URL(process.env.APP_URL ?? "http://localhost:3000").origin;

const terminal = createInterface({ input: process.stdin, output: process.stdout });
const key = (await terminal.question("Cole a chave de acesso criada na SArIA e tecle Enter: ")).trim();
terminal.close();

const response = await fetch(`${url}/api/mcp`, {
  method: "POST",
  headers: { authorization: `Bearer ${key}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
}).catch(() => stop(`A SArIA não respondeu em ${url}. Abra com "npm run dev" em outra janela e rode este comando de novo.`));
if (response.status === 401) stop("Esta chave não vale. Crie outra em Conectar ao Claude, na SArIA.");
if (!response.ok) stop(`A SArIA respondeu com o erro ${response.status}.`);

const file = join(folder, "claude_desktop_config.json");
/** @type {{ mcpServers?: Record<string, unknown> }} */
let config = {};
if (existsSync(file)) {
  const current = readFileSync(file, "utf8");
  try {
    config = current.trim() ? JSON.parse(current) : {};
  } catch {
    stop(`O arquivo ${file} não é um JSON válido. Corrija antes de continuar. Nada foi alterado.`);
  }
  copyFileSync(file, `${file}.antes-da-saria`);
}
config.mcpServers = {
  ...config.mcpServers,
  // Caminhos completos, porque o app não abre pelo Terminal e não conhece o PATH dele.
  saria: {
    command: process.execPath,
    args: [fileURLToPath(new URL("claude-bridge.js", import.meta.url))],
    env: { SARIA_URL: url, SARIA_KEY: key },
  },
};
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
console.log("\nPronto. Feche o app do Claude por completo (Cmd+Q no Mac) e abra de novo. Depois peça: “Liste meus projetos na SArIA”.");

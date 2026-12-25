import { spawn } from "node:child_process";
import { join } from "node:path";

const TIMEOUT_MS = 60_000;
const MEMORY_MB = 512;
const OUTPUT_MAX = 32 * 1024 * 1024;

/** @typedef {import("#src/domain/documents/document.js").DocumentFailure} DocumentFailure */
/** @typedef {{ pages: string[] } | { failure: DocumentFailure }} Extraction */

/** Um PDF por vez, para vários envios juntos não esgotarem a máquina. @type {Promise<unknown>} */
let queue = Promise.resolve();

/** @param {import("#src/domain/documents/document.js").DocumentType} type @param {Uint8Array} bytes @returns {Promise<Extraction>} */
export function extractText(type, bytes) {
  if (type !== "PDF") return Promise.resolve({ pages: [decode(bytes)] });
  const reading = queue.then(() => readPdf(bytes));
  queue = reading;
  return reading;
}

/** UTF-8 ou, em arquivos antigos do Windows, Windows-1252. @param {Uint8Array} bytes */
function decode(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Nunca rejeita. @param {Uint8Array} bytes @returns {Promise<Extraction>} */
function readPdf(bytes) {
  const root = /* turbopackIgnore: true */ process.cwd();
  const script = join(root, "src/services/document-processing/read-pdf.js");
  return new Promise((resolve) => {
    // Sem variáveis de ambiente, sem escrita em disco e só com leitura do próprio código.
    const child = spawn(
      process.execPath,
      ["--permission", `--allow-fs-read=${join(root, "node_modules")}`, `--allow-fs-read=${join(root, "package.json")}`, `--allow-fs-read=${script}`, `--max-old-space-size=${MEMORY_MB}`, script],
      { env: { NODE_ENV: "production" }, stdio: ["pipe", "pipe", "pipe"] },
    );
    /** @type {Buffer[]} */
    const output = [];
    let size = 0;
    let problem = "";
    /** @type {DocumentFailure} */
    let failure = "UNREADABLE";
    const timer = setTimeout(() => {
      failure = "TIMEOUT";
      child.kill("SIGKILL");
    }, TIMEOUT_MS);
    child.stdout.on("data", (chunk) => {
      size += chunk.length;
      if (size > OUTPUT_MAX) {
        failure = "TOO_LONG";
        child.kill("SIGKILL");
      } else output.push(chunk);
    });
    child.stderr.on("data", (chunk) => (problem = `${problem}${chunk}`.slice(0, 2000)));
    child.stdin.on("error", () => {});
    child.on("error", (error) => (problem = error.message));
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) return resolve(JSON.parse(Buffer.concat(output).toString("utf8")));
      console.error(`[documentos] a leitura do PDF parou (${failure})`, problem);
      resolve({ failure });
    });
    child.stdin.end(bytes);
  });
}

/**
 * Registro dos tipos de diagrama. Um tipo novo é uma entrada nova aqui, com
 * seus textos em `src/messages`; o editor não muda.
 */

export const DIAGRAM_TYPES = /** @type {const} */ ([
  "flowchart",
  "architecture",
  "infrastructure",
  "mindmap",
  "sequence",
]);

/** @typedef {(typeof DIAGRAM_TYPES)[number]} DiagramType */
/** @typedef {"rect" | "window" | "server" | "hexagon" | "pill" | "diamond" | "slanted" | "cylinder" | "queue" | "person" | "dashed" | "group" | "topic" | "participant"} Shape */
/** @typedef {{ key: string, input: "text" | "multiline" | "select", options?: readonly string[] }} PropField */
/**
 * @typedef {object} KindDefinition
 * @property {Shape} shape
 * @property {{ width: number, height: number }} size
 * @property {boolean} [container] pode conter outros nós
 * @property {boolean} [caption] mostra o tipo ou a tecnologia sob o rótulo
 * @property {false} [incoming] não recebe conexões
 * @property {false} [outgoing] não origina conexões
 */
/**
 * @typedef {object} TypeDefinition
 * @property {Record<string, KindDefinition>} kinds na ordem da paleta
 * @property {string} defaultKind criado ao soltar uma conexão no vazio
 * @property {readonly PropField[]} nodeFields
 * @property {readonly PropField[]} edgeFields
 * @property {boolean} [selfEdges]
 * @property {boolean} [tree] cada nó tem no máximo uma origem, sem ciclos
 * @property {boolean} [simulated] aceita regras e pode ser simulado
 * @property {boolean} [ordered] a posição é calculada pela ordem das mensagens
 */

/** @type {PropField} */
const description = { key: "description", input: "multiline" };
/** @type {PropField} */
const technology = { key: "technology", input: "text" };

const box = { width: 180, height: 72 };
const area = { width: 420, height: 280 };

/** @type {Record<DiagramType, TypeDefinition>} */
export const TYPES = {
  flowchart: {
    kinds: {
      "flow.start": { shape: "pill", size: { width: 140, height: 52 }, incoming: false },
      "flow.task": { shape: "rect", size: box },
      "flow.decision": { shape: "diamond", size: { width: 200, height: 120 } },
      "flow.data": { shape: "slanted", size: box },
      "flow.end": { shape: "pill", size: { width: 140, height: 52 }, outgoing: false },
      "flow.group": { shape: "group", size: area, container: true },
    },
    defaultKind: "flow.task",
    simulated: true,
    nodeFields: [description],
    edgeFields: [description],
  },
  architecture: {
    kinds: {
      "arch.service": { shape: "rect", size: box, caption: true },
      "arch.client": { shape: "window", size: box, caption: true },
      "arch.database": { shape: "cylinder", size: { width: 170, height: 96 }, caption: true },
      "arch.queue": { shape: "queue", size: { width: 190, height: 72 }, caption: true },
      "arch.external": { shape: "dashed", size: box, caption: true },
      "arch.person": { shape: "person", size: { width: 150, height: 104 }, caption: true },
      "arch.boundary": { shape: "group", size: area, container: true },
    },
    defaultKind: "arch.service",
    nodeFields: [technology, description],
    edgeFields: [{ key: "protocol", input: "text" }, description],
  },
  infrastructure: {
    kinds: {
      "infra.server": { shape: "server", size: box, caption: true },
      "infra.container": { shape: "hexagon", size: box, caption: true },
      "infra.balancer": { shape: "slanted", size: box, caption: true },
      "infra.firewall": { shape: "dashed", size: box, caption: true },
      "infra.database": { shape: "cylinder", size: { width: 170, height: 96 }, caption: true },
      "infra.storage": { shape: "cylinder", size: { width: 170, height: 96 }, caption: true },
      "infra.network": { shape: "group", size: area, container: true },
    },
    defaultKind: "infra.server",
    nodeFields: [technology, { key: "address", input: "text" }, description],
    edgeFields: [{ key: "protocol", input: "text" }, description],
  },
  mindmap: {
    kinds: { "mind.topic": { shape: "topic", size: { width: 160, height: 48 } } },
    defaultKind: "mind.topic",
    nodeFields: [description],
    edgeFields: [],
    tree: true,
  },
  sequence: {
    kinds: {
      "seq.participant": { shape: "participant", size: { width: 160, height: 52 } },
      "seq.actor": { shape: "pill", size: { width: 160, height: 52 } },
    },
    defaultKind: "seq.participant",
    nodeFields: [technology, description],
    edgeFields: [{ key: "message", input: "select", options: ["sync", "async", "reply"] }, description],
    selfEdges: true,
    ordered: true,
  },
};

/** @param {DiagramType} type @param {string} kind @returns {KindDefinition | undefined} */
export const kindOf = (type, kind) =>
  Object.hasOwn(TYPES[type].kinds, kind) ? TYPES[type].kinds[kind] : undefined;

/** Tipo de nó que agrupa outros, se o diagrama tiver um. @param {DiagramType} type */
export const containerKind = (type) =>
  Object.keys(TYPES[type].kinds).find((kind) => TYPES[type].kinds[kind].container);

import { describe, expect, test } from "vitest";
import { applyOperations } from "#src/domain/diagrams/operations.js";
import { diagramSchema, emptyDiagram, nodeSchema } from "#src/domain/diagrams/schema.js";
import { readEdgeRules, readNodeRules, readValue, plainNumbers, rulesToOperations, writeEdgeRules, writeNodeRules } from "#src/domain/simulation/contract.js";
import { MAX_STEPS, receivedAt, runFlow } from "#src/domain/simulation/engine.js";
import { checkFlow } from "#src/domain/simulation/flow.js";
import { evaluate, produce } from "#src/domain/simulation/rules.js";

/** @typedef {import("#src/domain/simulation/schema.js").Value} Value */

/** @param {string} kind @param {string} id @param {Record<string, unknown>} [behavior] */
const node = (kind, id, behavior) =>
  nodeSchema.parse({
    id, kind: `flow.${kind}`, label: id, position: { x: 0, y: 0 }, size: { width: 100, height: 50 },
    ...(behavior && { behavior: { inputs: [], validations: [], transforms: [], ...behavior } }),
  });
/** @param {string} source @param {string} target @param {Record<string, unknown>} [behavior] @returns {any} */
const edge = (source, target, behavior) => ({
  id: `${source}-${target}${behavior?.on ? "-falha" : ""}`, source, target, label: "", props: {}, ...(behavior && { behavior: { on: "success", order: 0, when: null, ...behavior } }),
});
/** @param {unknown[]} nodes @param {unknown[]} edges */
const flow = (nodes, edges) => diagramSchema.parse({ ...emptyDiagram("flowchart"), nodes, edges });
/** @param {any} value @returns {any} */
const operand = (value) => (typeof value === "string" && value.startsWith("$") ? { ref: value.slice(1) } : { value });
/** @param {string} field @param {string} op @param {any} [value] @param {any} [upTo] @returns {any} */
const when = (field, op, value, upTo) => ({ field, op, value: value === undefined ? null : operand(value), upTo: upTo === undefined ? null : operand(upTo) });
/** @param {any[]} conditions @returns {any} */
const all = (...conditions) => ({ match: "all", conditions });
/** @param {any[]} conditions @returns {any} */
const any = (...conditions) => ({ match: "any", conditions });
/** @param {string} target @param {string} op @param {any} [a] @param {any} [b] @returns {any} */
const make = (target, op, a, b) => ({ target, op, a: a === undefined ? null : operand(a), b: b === undefined ? null : operand(b) });

const inputs = [
  { name: "pedido.valor", type: "number", required: true },
  { name: "cliente.tipo", type: "text", required: false },
];
/** Pedido com desconto, aprovação acima de 1000 e um caminho para a falha da cobrança. */
const order = () =>
  flow(
    [
      node("start", "inicio", { inputs }),
      node("task", "validar", { validations: [{ rule: all(when("pedido.valor", "gt", 0)), message: "O valor precisa ser positivo." }] }),
      node("task", "desconto", { transforms: [make("desconto", "multiply", "$pedido.valor", 0.1), make("total", "subtract", "$pedido.valor", "$desconto"), make("desconto", "remove")] }),
      node("decision", "alto"),
      node("task", "cobrar"),
      node("end", "aprovado"),
      node("end", "revisao"),
      node("end", "recusado"),
    ],
    [
      edge("inicio", "validar"),
      edge("validar", "desconto"),
      edge("validar", "recusado", { on: "failure" }),
      edge("desconto", "alto"),
      edge("alto", "cobrar"),
      edge("alto", "revisao", { when: all(when("total", "gt", 1000)) }),
      edge("cobrar", "aprovado"),
      edge("cobrar", "revisao", { on: "failure" }),
    ],
  );
/** @param {import("#src/domain/simulation/engine.js").SimulationResult} result */
const path = ({ steps }) => steps.map(({ nodeId }) => nodeId);

describe("motor", () => {
  test("percorre o fluxo, produz valores e registra por que escolheu cada caminho", () => {
    const result = runFlow(order(), { inputs: { "pedido.valor": 2000 } });
    expect(result.outcome).toBe("COMPLETED");
    expect(path(result)).toEqual(["inicio", "validar", "desconto", "alto", "revisao"]);
    expect(result.output).toEqual({ "pedido.valor": 2000, total: 1800 });
    expect(result.steps[2].produced).toEqual([{ name: "desconto", value: null }, { name: "total", value: 1800 }]);
    expect(result.steps[3]).toMatchObject({
      options: [{ edgeId: "alto-revisao", result: { passed: true, conditions: [{ field: "total", actual: 1800, op: "gt", expected: 1000, passed: true }] } }],
      next: { edgeId: "alto-revisao", why: "condition" },
    });
    expect([...receivedAt(result, 3)]).toEqual([["pedido.valor", 2000], ["total", 1800]]);
  });

  test("sem condição verdadeira, segue pela saída sem condição", () => {
    const result = runFlow(order(), { inputs: { "pedido.valor": 100 } });
    expect(path(result).slice(-3)).toEqual(["alto", "cobrar", "aprovado"]);
    expect(result.steps[3].next?.why).toBe("otherwise");
  });

  test("a falha segue pelo caminho de erro, com a mensagem", () => {
    const result = runFlow(order(), { inputs: { "pedido.valor": -5 } });
    expect(result.outcome).toBe("COMPLETED");
    expect(path(result)).toEqual(["inicio", "validar", "recusado"]);
    expect(result.steps[1]).toMatchObject({ failure: { code: "VALIDATION", message: "O valor precisa ser positivo." }, next: { why: "failure" } });
  });

  test("a falha sem caminho encerra e diz o que faltou", () => {
    const missing = runFlow(order(), { inputs: {} });
    expect(missing).toMatchObject({ outcome: "FAILED", steps: [{ failure: { code: "MISSING", field: "pedido.valor" }, next: null }] });
    const wrong = runFlow(order(), { inputs: { "pedido.valor": "mil" } });
    expect(wrong.steps[0].failure).toEqual({ code: "TYPE", field: "pedido.valor", expected: "number", actual: "text" });
  });

  test("uma etapa pode falhar de propósito", () => {
    const result = runFlow(order(), { inputs: { "pedido.valor": 100 }, failures: ["cobrar"] });
    expect(path(result).slice(-2)).toEqual(["cobrar", "revisao"]);
    expect(result.steps.at(-2)?.failure).toEqual({ code: "FORCED" });
  });

  test("a etapa que falha não altera nenhum valor", () => {
    const diagram = flow(
      [node("start", "a"), node("task", "b", { transforms: [make("x", "set", 1), make("y", "divide", "$x", 0)] }), node("end", "c")],
      [edge("a", "b"), edge("b", "c"), edge("b", "c", { on: "failure" })],
    );
    const result = runFlow(diagram, { inputs: {} });
    expect(result.steps[1]).toMatchObject({ produced: [], failure: { code: "DIVISION_BY_ZERO", field: "y" } });
    expect(result.output).toEqual({});
  });

  test("nenhuma saída serve", () => {
    const diagram = flow(
      [node("start", "a", { inputs: [{ name: "n", type: "number", required: true }] }), node("end", "b")],
      [edge("a", "b", { when: all(when("n", "gt", 10)) })],
    );
    expect(checkFlow(diagram)).toEqual([{ code: "NO_FALLBACK", blocking: false, nodeId: "a" }]);
    expect(runFlow(diagram, { inputs: { n: 1 } })).toMatchObject({ outcome: "FAILED", steps: [{ failure: { code: "NO_TRANSITION" }, options: [{ result: { passed: false } }] }] });
  });

  test.each([
    ["pela condição", 3, "COMPLETED", 7],
    ["no limite de passos", 1e6, "STOPPED", MAX_STEPS],
  ])("um ciclo termina %s", (_, until, outcome, length) => {
    const diagram = flow(
      [node("start", "a", { transforms: [make("n", "set", 0)] }), node("task", "b", { transforms: [make("n", "add", "$n", 1)] }), node("task", "c"), node("end", "d")],
      [edge("a", "b"), edge("b", "d", { when: all(when("n", "gte", until)) }), edge("b", "c"), edge("c", "b")],
    );
    const result = runFlow(diagram, { inputs: {} });
    expect(result.outcome).toBe(outcome);
    expect(result.steps).toHaveLength(length);
  });

  test("com problemas que impedem, não executa", () => {
    expect(() => runFlow(flow([node("task", "a")], []), { inputs: {} })).toThrow(expect.objectContaining({ code: "SIMULATION_NOT_READY" }));
  });

  test("o registro tem limite, mesmo com muitos valores por passo", () => {
    const transforms = Array.from({ length: 30 }, (_, i) => make(`t${i}`, "set", "x".repeat(2000)));
    const diagram = flow([node("start", "a"), node("task", "b", { transforms }), node("task", "c")], [edge("a", "b"), edge("b", "c"), edge("c", "b")]);
    const result = runFlow(diagram, { inputs: {} });
    expect(result.outcome).toBe("STOPPED");
    expect(JSON.stringify(result.steps).length).toBeLessThan(700_000);
  });

  test("100 execuções do mesmo fluxo com decisão e falha dão o mesmo resultado", () => {
    const run = () => JSON.stringify(runFlow(order(), { inputs: { "pedido.valor": 100, "cliente.tipo": "VIP" }, failures: ["cobrar"] }));
    const first = run();
    for (let i = 0; i < 100; i++) expect(run()).toBe(first);
  });

  test("entradas desconhecidas são apontadas e não entram", () => {
    const result = runFlow(order(), { inputs: { "pedido.valor": 1, valor: 2 } });
    expect(result.ignored).toEqual(["valor"]);
    expect(result.output).not.toHaveProperty("valor");
  });
});

describe("conferência do fluxo", () => {
  const codes = (/** @type {any} */ diagram) => checkFlow(diagram).map(({ code, nodeId, field }) => [code, nodeId, field].filter(Boolean).join(" "));
  test.each([
    ["sem início", flow([node("task", "a")], []), ["NO_START"]],
    ["dois inícios", flow([node("start", "a"), node("start", "b"), node("end", "c")], [edge("a", "c"), edge("b", "c")]), ["MANY_STARTS a", "MANY_STARTS b"]],
    ["decisão sem regras", flow([node("start", "a"), node("decision", "b"), node("end", "c"), node("end", "d")], [edge("a", "b"), edge("b", "c"), edge("b", "d")]), ["AMBIGUOUS b"]],
    ["etapa sem saída e etapa solta", flow([node("start", "a"), node("task", "b"), node("task", "c")], [edge("a", "b")]), ["DEAD_END b", "UNREACHABLE c"]],
    ["grupo no caminho", flow([node("start", "a"), node("group", "g")], [edge("a", "g")]), ["GROUP_IN_PATH a"]],
    ["campo que ninguém produz", flow([node("start", "a"), node("end", "b", { validations: [{ rule: all(when("x", "filled"), when("y", "eq", "$z")), message: "m" }] })], [edge("a", "b")]), ["UNKNOWN_FIELD b x", "UNKNOWN_FIELD b y", "UNKNOWN_FIELD b z"]],
    ["pronto", order(), []],
    ["outro tipo de diagrama", emptyDiagram("mindmap"), ["NOT_FLOWCHART"]],
  ])("%s", (_, diagram, expected) => expect(codes(diagram)).toEqual(expected));
});

describe("condições", () => {
  /** @type {Map<string, Value>} */
  const data = new Map(Object.entries({ n: 10, t: "Compra VIP", d: "2026-05-10", s: true, l: ["a", "b"], v: "" }));
  test.each([
    [when("n", "eq", 10), true],
    [when("n", "ne", 10), false],
    [when("n", "between", 1, 10), true],
    [when("n", "between", 11, 20), false],
    [when("n", "in", [1, 10]), true],
    [when("d", "lt", "2026-06-01"), true],
    [when("t", "contains", "VIP"), true],
    [when("t", "startsWith", "VIP"), false],
    [when("t", "endsWith", "VIP"), true],
    [when("l", "contains", "b"), true],
    [when("s", "eq", true), true],
    [when("v", "empty"), true],
    [when("x", "empty"), true],
    [when("x", "filled"), false],
  ])("%j", (condition, passed) => expect(evaluate(all(condition), data)).toMatchObject({ passed, failure: null }));

  test.each([
    [when("n", "gt", "10"), "TYPE"],
    [when("t", "gt", "abc"), "ORDER"],
    [when("n", "contains", "1"), "TYPE"],
    [when("t", "in", [1, 2]), "TYPE"],
    [when("x", "eq", 1), "MISSING"],
    [when("n", "eq", "$x"), "MISSING"],
    [when("s", "gt", false), "ORDER"],
  ])("%j é uma falha explicada", (condition, code) =>
    expect(evaluate(all(condition), data)).toMatchObject({ passed: false, failure: { code }, conditions: [{ passed: null }] }));

  test("para assim que o resultado está decidido", () => {
    const guarded = evaluate(all(when("x", "filled"), when("x", "gt", 1)), data);
    expect(guarded).toMatchObject({ passed: false, failure: null, conditions: [{ passed: false }, { passed: null }] });
    expect(evaluate(any(when("n", "eq", 10), when("x", "gt", 1)), data).passed).toBe(true);
    expect(evaluate(any(when("n", "eq", 1), when("n", "eq", 2)), data).passed).toBe(false);
  });
});

describe("transformações", () => {
  /** @type {Map<string, Value>} */
  const data = new Map(Object.entries({ n: 0.1, t: "Pedido " }));
  test.each([
    [make("x", "add", "$n", 0.2), 0.3],
    [make("x", "round", 1.005, 2), 1.01],
    [make("x", "round", -2.5, 0), -3],
    [make("x", "concat", "$t", 42), "Pedido 42"],
    [make("x", "set", [1, "a"]), [1, "a"]],
    [make("x", "remove"), undefined],
  ])("%j", (transform, value) => expect(produce(transform, data)).toEqual(value));
  test.each([
    [make("x", "add", "$t", 1), "TYPE"],
    [make("x", "multiply", 1e308, 10), "NUMBER_LIMIT"],
    [make("x", "concat", "a".repeat(1500), "b".repeat(1500)), "TOO_LONG"],
  ])("falha %#", (transform, code) => expect(() => produce(transform, data)).toThrow(code));
});

describe("regras escritas", () => {
  test("ida e volta sem perda", () => {
    for (const { behavior } of order().nodes) if (behavior) expect(readNodeRules(writeNodeRules(behavior)).value).toEqual(behavior);
    for (const { behavior } of order().edges) if (behavior) expect(readEdgeRules(writeEdgeRules(behavior)).value).toEqual(behavior);
  });

  test("aponta cada problema com o caminho", () => {
    const { value, issues } = readNodeRules({
      inputs: [{ name: "a b", type: "text", required: true }, { name: "x", type: "text", required: true }, { name: "x", type: "text", required: true }],
      validations: [{ match: "all", message: " ", conditions: [{ field: "x", op: "gt", value: { kind: "number", value: "1,5" }, up_to: { kind: "none", value: "" } }] }],
      transforms: [{ target: "__proto__", op: "set", a: { kind: "none", value: "" }, b: { kind: "none", value: "" } }],
    });
    expect(value).toBeNull();
    expect(issues).toEqual([
      { path: "inputs.0.name", code: "FIELD_NAME" },
      { path: "inputs.2.name", code: "REPEATED" },
      { path: "validations.0.message", code: "MESSAGE" },
      { path: "validations.0.0.value", code: "NUMBER" },
      { path: "transforms.0.target", code: "FIELD_NAME" },
      { path: "transforms.0.a", code: "VALUE" },
    ]);
  });

  test("uma lista só converte o que é escrito como número", () => {
    expect(readValue("list", "1; 007; b;", plainNumbers)).toEqual({ value: [1, "007", "b"] });
    expect(readValue("date", "2026-02-30", plainNumbers)).toEqual({ code: "DATE" });
  });

  test("a proposta vira operações, que podem ser desfeitas, e o igual não muda nada", () => {
    const diagram = flow([node("start", "a"), node("end", "b")], [edge("a", "b")]);
    const rules = {
      summary: "",
      nodes: [{ id: "a", ...writeNodeRules({ inputs: /** @type {any} */ (inputs), validations: [], transforms: [] }) }],
      edges: [{ id: "a-b", ...writeEdgeRules(null) }],
    };
    const operations = rulesToOperations(diagram, rules);
    expect(operations).toHaveLength(1);
    const { diagram: next, inverse } = applyOperations(diagram, operations);
    expect(next.nodes[0].behavior?.inputs).toEqual(inputs);
    expect(rulesToOperations(next, rules)).toEqual([]);
    expect(applyOperations(next, inverse).diagram.nodes[0].behavior).toBeNull();
    expect(() => rulesToOperations(diagram, { ...rules, nodes: [{ ...rules.nodes[0], id: "z" }] })).toThrow("DIAGRAM_INVALID");
  });

  test("só fluxogramas aceitam regras", () => {
    const diagram = emptyDiagram("mindmap");
    const topic = { ...node("task", "a", {}), kind: "mind.topic" };
    expect(() => applyOperations(diagram, [{ op: "node.add", node: topic }])).toThrow(expect.objectContaining({ details: expect.objectContaining({ problem: "NOT_SIMULATED" }) }));
  });
});

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { absoluteRects } from "#src/domain/diagrams/geometry.js";
import { applyOperations } from "#src/domain/diagrams/operations.js";
import { emptyDiagram } from "#src/domain/diagrams/schema.js";
import { orderedParticipants } from "#src/domain/diagrams/sequence.js";
import { DIAGRAM_TYPES, TYPES } from "#src/domain/diagrams/types.js";
import { addBranch, addNode, connect, drop, extract, group, insert, outermost, removeSelection, ungroup } from "#src/features/diagrams/editor/commands.js";
import { createSaver, pendingSave } from "#src/features/diagrams/editor/saver.js";
import { createEditorStore } from "#src/features/diagrams/editor/store.js";
import { renderSvg, wrapText } from "#src/features/diagrams/svg.js";
import { t } from "#src/messages/pt-br.js";

/** @typedef {import("#src/domain/diagrams/schema.js").Diagram} Diagram */
/** @typedef {import("#src/domain/diagrams/schema.js").Operation} Operation */

/** @param {Diagram} diagram @param {Operation[]} operations */
const run = (diagram, operations) => applyOperations(diagram, operations).diagram;
/** @param {Diagram} diagram @param {string} kind @param {number} x @param {number} y */
function add(diagram, kind, x, y) {
  const { operations, nodes: [id] } = addNode(diagram, { kind, center: { x, y } });
  return { diagram: run(diagram, operations), id };
}
/** Grupo com um serviço dentro e outro fora. */
function nested() {
  const g = add(emptyDiagram("architecture"), "arch.boundary", 300, 300);
  const inside = add(g.diagram, "arch.service", 300, 300);
  const outside = add(inside.diagram, "arch.service", 1000, 300);
  return { diagram: outside.diagram, group: g.id, inside: inside.id, outside: outside.id };
}
/** @param {Diagram} diagram @param {string} id */
const parentOf = (diagram, id) => diagram.nodes.find((node) => node.id === id)?.parentId;

describe("comandos", () => {
  test("cria o nó dentro do grupo sob o ponto", () => {
    const { diagram, group: id, inside, outside } = nested();
    expect(parentOf(diagram, inside)).toBe(id);
    expect(parentOf(diagram, outside)).toBeNull();
    const rect = absoluteRects(diagram).get(inside);
    expect(rect && rect.x + rect.width / 2).toBeCloseTo(300, -1);
  });

  test("não empilha nós criados no mesmo ponto", () => {
    let diagram = emptyDiagram("flowchart");
    for (let i = 0; i < 5; i++) diagram = run(diagram, addNode(diagram, { kind: "flow.task", center: { x: 0, y: 0 }, avoid: true }).operations);
    expect(new Set(diagram.nodes.map(({ position }) => `${position.x},${position.y}`)).size).toBe(5);
  });

  test("soltar entra e sai de grupos sem mover na tela", () => {
    const { diagram, group: id, inside, outside } = nested();
    const into = run(diagram, drop(diagram, new Map([[outside, { x: 200, y: 260 }]])));
    expect(parentOf(into, outside)).toBe(id);
    expect(absoluteRects(into).get(outside)).toMatchObject({ x: 200, y: 260 });
    const out = run(diagram, drop(diagram, new Map([[inside, { x: 2000, y: 0 }]])));
    expect(parentOf(out, inside)).toBeNull();
    expect(drop(diagram, new Map(diagram.nodes.map((node) => [node.id, node.position])))).toEqual([]);
  });

  test("um grupo não entra nele mesmo ao ser arrastado com o conteúdo", () => {
    const { diagram, group: id, inside } = nested();
    const operations = drop(diagram, new Map([[id, { x: 500, y: 500 }], [inside, { x: 0, y: 0 }]]));
    expect(operations).toEqual([{ op: "node.move", id, position: { x: 500, y: 500 } }]);
  });

  test("agrupar e desagrupar preservam as posições", () => {
    const { diagram, group: id, outside } = nested();
    const before = absoluteRects(diagram);
    const grouped = group(diagram, [id, outside]);
    const result = run(diagram, grouped.operations);
    expect(parentOf(result, id)).toBe(grouped.nodes[0]);
    expect(absoluteRects(result).get(outside)).toEqual(before.get(outside));
    const released = run(result, ungroup(result, grouped.nodes).operations);
    expect(absoluteRects(released)).toEqual(before);
  });

  test("copiar leva o conteúdo do grupo e as conexões internas", () => {
    const { diagram, group: id, inside, outside } = nested();
    const linked = run(diagram, [connect(diagram, inside, outside).operation, connect(diagram, id, inside).operation]);
    const copied = insert(linked, extract(linked, [id]));
    const result = run(linked, copied.operations);
    expect(result.nodes).toHaveLength(5);
    expect(result.edges).toHaveLength(3);
    expect(copied.nodes).toHaveLength(1);
  });

  test("excluir um grupo e o que está nele não repete a operação", () => {
    const { diagram, group: id, inside } = nested();
    expect(outermost(diagram, [id, inside])).toEqual([id]);
    expect(run(diagram, removeSelection(diagram, { nodes: [id, inside], edges: [] })).nodes).toHaveLength(1);
  });

  test("mapa mental cria ramos já organizados", () => {
    const root = add(emptyDiagram("mindmap"), "mind.topic", 0, 0);
    let { diagram } = root;
    for (let i = 0; i < 6; i++) diagram = run(diagram, addBranch(diagram, root.id).operations);
    expect(diagram.edges).toHaveLength(6);
    expect(new Set(diagram.nodes.map(({ position }) => `${position.x},${position.y}`)).size).toBe(7);
  });

  test("sequência insere participante na coluna e mensagens no fim", () => {
    let diagram = emptyDiagram("sequence");
    for (let i = 0; i < 3; i++) diagram = run(diagram, addNode(diagram, { kind: "seq.participant", center: { x: 0, y: 0 }, avoid: true }).operations);
    const [first, second] = orderedParticipants(diagram);
    const { operations, nodes: [id] } = addNode(diagram, { kind: "seq.actor", center: { x: 240, y: 0 } });
    diagram = run(diagram, operations);
    expect(orderedParticipants(diagram).map((node) => node.id).indexOf(id)).toBe(1);
    expect(diagram.nodes.map((node) => node.position.x).sort((a, b) => a - b)).toEqual([0, 240, 480, 720]);
    diagram = run(diagram, [connect(diagram, first.id, second.id).operation]);
    diagram = run(diagram, [connect(diagram, second.id, first.id).operation]);
    expect(diagram.edges.map((edge) => edge.props.order)).toEqual([1, 2]);
    const copied = run(diagram, insert(diagram, extract(diagram, [first.id, second.id])).operations);
    expect(copied.nodes.map((node) => node.position.x).sort((a, b) => a - b)).toEqual([0, 240, 480, 720, 960, 1200]);
  });
});

describe("estado do editor", () => {
  const setup = () => {
    const { diagram, id } = add(emptyDiagram("flowchart"), "flow.task", 0, 0);
    /** @type {Operation[]} */ const sent = [];
    /** @type {string[]} */ const problems = [];
    let time = 0;
    const store = createEditorStore({ diagram, now: () => time, onOperations: (operations) => sent.push(...operations), onProblem: (problem) => problems.push(problem) });
    const label = (/** @type {string} */ text) => store.commit([{ op: "node.update", id, patch: { label: text } }], { merge: "label" });
    const current = () => store.getState().diagram.nodes[0]?.label;
    return { store, id, sent, problems, label, current, wait: (/** @type {number} */ ms) => (time += ms) };
  };

  test("digitar vira um passo só, com pausa vira dois", () => {
    const { store, label, current, wait } = setup();
    for (const text of ["P", "Pe", "Ped"]) label(text);
    wait(5000);
    label("Pedido");
    store.undo();
    expect(current()).toBe("Ped");
    store.undo();
    expect(current()).toBe("");
    expect(store.getState().past).toEqual([]);
    store.redo();
    store.redo();
    expect(current()).toBe("Pedido");
  });

  test("o que se envia ao servidor reproduz o que está na tela", () => {
    const { store, id, sent, label } = setup();
    const start = store.getState().diagram;
    label("a");
    store.commit([{ op: "node.remove", id }]);
    store.undo();
    store.undo();
    store.redo();
    expect(run(start, sent)).toEqual(store.getState().diagram);
  });

  test("uma mudança recusada avisa e não envia nada", () => {
    const { store, id, sent, problems } = setup();
    expect(store.commit([connect(store.getState().diagram, id, id).operation])).toBe(false);
    expect(problems).toEqual(["SELF_EDGE"]);
    expect(sent).toEqual([]);
  });

  test("a seleção esquece o que foi excluído", () => {
    const { store, id } = setup();
    store.select({ nodes: [id] });
    store.commit([{ op: "node.remove", id }]);
    expect(store.getState().selection.nodes).toEqual([]);
  });
});

describe("salvamento automático", () => {
  /** @type {{ body: any, reply: (response: Response | Error) => void }[]} */ let calls;
  /** @type {string[]} */ let statuses;
  /** @param {string} id @returns {Operation} */
  const op = (id) => ({ op: "node.remove", id });
  const saver = () => createSaver({ url: "/d", revision: 1, onStatus: (status) => statuses.push(status) });
  const settle = () => vi.advanceTimersByTimeAsync(0);
  const ok = (/** @type {number} */ revision) => Response.json({ revision });

  beforeEach(() => {
    vi.useFakeTimers();
    calls = [];
    statuses = [];
    vi.stubGlobal("fetch", (/** @type {string} */ _, /** @type {RequestInit} */ init) =>
      new Promise((resolve, reject) => {
        calls.push({
          body: JSON.parse(String(init.body)),
          reply: (response) => (response instanceof Error ? reject(response) : resolve(response)),
        });
      }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  test("junta mudanças próximas e usa a revisão recebida", async () => {
    const s = saver();
    s.push([op("a")]);
    s.push([op("b")]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toMatchObject({ revision: 1, operations: [op("a"), op("b")] });
    s.push([op("c")]);
    calls[0].reply(ok(2));
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls[1].body).toMatchObject({ revision: 2, operations: [op("c")] });
    calls[1].reply(ok(3));
    await settle();
    expect(statuses.at(-1)).toBe("saved");
    expect(s.dirty()).toBe(false);
  });

  test("sem rede, repete a mesma gravação e guarda o que vier depois", async () => {
    const s = saver();
    s.push([op("a")]);
    await vi.advanceTimersByTimeAsync(1000);
    calls[0].reply(new TypeError("offline"));
    await settle();
    expect(statuses.at(-1)).toBe("offline");
    s.push([op("b")]);
    s.retry();
    await vi.advanceTimersByTimeAsync(10);
    expect(calls[1].body).toEqual(calls[0].body);
    calls[1].reply(ok(2));
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls[2].body.operations).toEqual([op("b")]);
  });

  test("em conflito, para de enviar", async () => {
    const s = saver();
    s.push([op("a")]);
    await vi.advanceTimersByTimeAsync(1000);
    calls[0].reply(Response.json({ error: { code: "DIAGRAM_CONFLICT" } }, { status: 409 }));
    await settle();
    s.push([op("b")]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(statuses.at(-1)).toBe("conflict");
    expect(calls).toHaveLength(1);
  });

  test("ao sair, envia na hora e quem reabre espera terminar", async () => {
    const s = saver();
    s.push([op("a")]);
    s.leave();
    await settle();
    expect(calls).toHaveLength(1);
    let opened = false;
    void pendingSave("/d").then(() => (opened = true));
    await settle();
    expect(opened).toBe(false);
    calls[0].reply(ok(2));
    await settle();
    expect(opened).toBe(true);
  });
});

describe("exportação", () => {
  const measure = (/** @type {string} */ text, /** @type {{ size: number }} */ font) => text.length * font.size * 0.5;

  test.each(DIAGRAM_TYPES)("%s: desenha todos os elementos, sem valores quebrados", (type) => {
    let diagram = emptyDiagram(type);
    Object.keys(TYPES[type].kinds).forEach((kind, i) => {
      diagram = run(diagram, addNode(diagram, { kind, center: { x: i * 600, y: i * 500 } }).operations);
    });
    const { svg, width, height } = renderSvg(diagram, { title: "t", measure });
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    expect(svg.match(/<g transform/g)).toHaveLength(diagram.nodes.length);
    expect(width > 0 && height > 0).toBe(true);
  });

  test("escapa o que a pessoa escreveu", () => {
    const { diagram, id } = add(emptyDiagram("flowchart"), "flow.task", 0, 0);
    const named = run(diagram, [{ op: "node.update", id, patch: { label: '<script>alert("x")</script>\u0000&' } }]);
    const { svg } = renderSvg(named, { title: "</title><script>", measure: () => 1 });
    expect(svg).not.toContain("<script");
    expect(svg).not.toContain("\u0000");
  });

  test("quebra linhas, parte palavras longas e corta com reticências", () => {
    const chars = (/** @type {string} */ text) => text.length;
    expect(wrapText("Pedido foi recebido", 10, 5, chars)).toEqual(["Pedido foi", "recebido"]);
    expect(wrapText("abcdefghij", 4, 5, chars)).toEqual(["abcd", "efgh", "ij"]);
    expect(wrapText("um dois três quatro", 6, 2, chars)).toEqual(["um", "dois…"]);
  });
});

test("todo tipo, elemento e campo tem texto na interface", () => {
  for (const type of DIAGRAM_TYPES) {
    expect(t.diagram.types[type]).toBeDefined();
    for (const kind of Object.keys(TYPES[type].kinds)) expect(t.diagram.kinds[kind], kind).toBeTruthy();
    for (const { key, options = [] } of [...TYPES[type].nodeFields, ...TYPES[type].edgeFields]) {
      for (const name of [key, ...options]) expect(t.diagram.fields[name], name).toBeTruthy();
    }
  }
});

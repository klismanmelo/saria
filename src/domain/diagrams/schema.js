import { z } from "zod";
import { edgeBehaviorSchema, nodeBehaviorSchema } from "../simulation/schema.js";
import { DIAGRAM_TYPES } from "./types.js";

export const SCHEMA_VERSION = 1;
export const MAX_NODES = 1000;
export const MAX_EDGES = 2000;
export const LABEL_MAX = 200;
export const DIAGRAM_NAME_MAX = 80;

const id = z.string().regex(/^[\w-]{1,64}$/);
const label = z.string().max(LABEL_MAX);
const coordinate = z.number().min(-1_000_000).max(1_000_000);
const position = z.strictObject({ x: coordinate, y: coordinate });
const length = z.number().min(20).max(10_000);
const size = z.strictObject({ width: length, height: length });
const propValue = z.union([z.string().max(2000), z.number(), z.boolean()]);
const propName = z.string().regex(/^[A-Za-z]\w{0,39}$/);
const props = z.record(propName, propValue).refine((value) => Object.keys(value).length <= 30);

export const nodeSchema = z.strictObject({
  id,
  kind: z.string().max(40),
  label,
  /** Relativa ao grupo quando `parentId` existe. */
  position,
  size,
  parentId: id.nullable().default(null),
  props: props.default({}),
  linkedDiagramId: z.uuid().nullable().default(null),
  /** Regras da simulação. Ausente em diagramas anteriores a ela. */
  behavior: nodeBehaviorSchema.nullable().optional(),
});

export const edgeSchema = z.strictObject({
  id,
  source: id,
  target: id,
  label: label.default(""),
  props: props.default({}),
  behavior: edgeBehaviorSchema.nullable().optional(),
});

export const diagramSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  type: z.enum(DIAGRAM_TYPES),
  nodes: z.array(nodeSchema).max(MAX_NODES),
  edges: z.array(edgeSchema).max(MAX_EDGES),
});

/** Em uma alteração de propriedades, `null` remove a propriedade. */
const propsPatch = z.record(propName, propValue.nullable());

export const operationSchema = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("node.add"), node: nodeSchema }),
  z.strictObject({
    op: z.literal("node.update"),
    id,
    patch: z.strictObject({
      kind: z.string().max(40).optional(),
      label: label.optional(),
      props: propsPatch.optional(),
      linkedDiagramId: z.uuid().nullable().optional(),
      behavior: nodeBehaviorSchema.nullable().optional(),
    }),
  }),
  z.strictObject({ op: z.literal("node.move"), id, position }),
  z.strictObject({ op: z.literal("node.resize"), id, size, position }),
  z.strictObject({ op: z.literal("node.setParent"), id, parentId: id.nullable(), position }),
  z.strictObject({ op: z.literal("node.remove"), id }),
  z.strictObject({ op: z.literal("edge.add"), edge: edgeSchema }),
  z.strictObject({
    op: z.literal("edge.update"),
    id,
    patch: z.strictObject({
      source: id.optional(),
      target: id.optional(),
      label: label.optional(),
      props: propsPatch.optional(),
      behavior: edgeBehaviorSchema.nullable().optional(),
    }),
  }),
  z.strictObject({ op: z.literal("edge.remove"), id }),
]);

export const operationsSchema = z.array(operationSchema).min(1).max(10_000);

const name = z
  .string()
  .transform((value) => value.trim().replace(/\s+/g, " "))
  .pipe(z.string().min(1, "NAME_REQUIRED").max(DIAGRAM_NAME_MAX, "NAME_TOO_LONG"));

export const createDiagramSchema = z.strictObject({
  name,
  type: z.enum(DIAGRAM_TYPES),
  /** Presente ao duplicar ou guardar uma cópia. */
  content: diagramSchema.optional(),
});
export const renameDiagramSchema = z.strictObject({ name });

const revision = z.int().min(1);
export const saveDiagramSchema = z.strictObject({
  revision,
  /** Identifica a tentativa, para repetir sem gravar duas vezes. */
  saveId: z.uuid(),
  operations: operationsSchema,
});
export const createVersionSchema = z.strictObject({ name });
export const restoreVersionSchema = z.strictObject({ revision });

/** @typedef {z.output<typeof diagramSchema>} Diagram */
/** @typedef {z.output<typeof nodeSchema>} DiagramNode */
/** @typedef {z.output<typeof edgeSchema>} DiagramEdge */
/** @typedef {z.output<typeof operationSchema>} Operation */
/** @typedef {{ x: number, y: number }} Point */
/** @typedef {{ width: number, height: number }} Size */
/** @typedef {Point & Size} Rect */
/** @typedef {import("./types.js").DiagramType} DiagramType */

/** @param {DiagramType} type @returns {Diagram} */
export const emptyDiagram = (type) => ({ schemaVersion: SCHEMA_VERSION, type, nodes: [], edges: [] });

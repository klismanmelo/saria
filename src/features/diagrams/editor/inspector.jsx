"use client";

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpDown, Copy, CornerDownRight, Group, Trash2, Ungroup, X } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { useEditor, useEditorState } from "./context.js";
import { Button } from "#src/components/ui/button.jsx";
import { Field, SelectField } from "#src/components/ui/field.jsx";
import { IconButton } from "#src/components/ui/icon-button.jsx";
import { connectionProblem } from "#src/domain/diagrams/rules.js";
import { LABEL_MAX } from "#src/domain/diagrams/schema.js";
import { COLUMN, moveMessage, moveParticipant, orderedMessages, orderedParticipants } from "#src/domain/diagrams/sequence.js";
import { TYPES, containerKind, kindOf } from "#src/domain/diagrams/types.js";
import { describeEdgeRule } from "#src/features/simulation/explain.js";
import { RulesSummary } from "#src/features/simulation/components/rules-dialog.jsx";
import { t } from "#src/messages/pt-br.js";

const text = t.diagram.editor;
const nameOf = (node) => node?.label || t.diagram.kinds[node?.kind] || "";

export function Inspector({ actions }) {
  const { editable, store } = useEditor();
  const diagram = useEditorState((state) => state.diagram);
  const { nodes, edges } = useEditorState((state) => state.selection);
  const count = nodes.length + edges.length;
  if (count === 0) return null;
  const node = count === 1 ? diagram.nodes.find(({ id }) => id === nodes[0]) : undefined;
  const edge = count === 1 ? diagram.edges.find(({ id }) => id === edges[0]) : undefined;

  return (
    <aside
      aria-label={text.inspector}
      className="hide-in-focus flex w-72 shrink-0 flex-col border-l max-2xl:in-data-[chat=open]:hidden border-line bg-panel max-md:absolute max-md:inset-x-0 max-md:bottom-0 max-md:z-20 max-md:max-h-[50%] max-md:w-auto max-md:border-t max-md:border-l-0"
    >
      <div className="flex min-h-12 items-center justify-between gap-2 border-b border-line py-1 pr-2 pl-4">
        <h2 className="truncate font-semibold">
          {node ? t.diagram.kinds[node.kind] : edge ? text.connection : text.selected(count)}
        </h2>
        <IconButton label={t.common.close} icon={X} side="left" onClick={() => store.select({})} />
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-5 overflow-y-auto p-4">
        {node && <NodePanel key={node.id} node={node} diagram={diagram} onEditRules={() => actions.editRules(node.id)} />}
        {edge && <EdgePanel key={edge.id} edge={edge} diagram={diagram} onEditRules={() => actions.editRules(edge.source)} />}
        {editable && <Actions diagram={diagram} nodes={nodes} node={node} actions={actions} />}
      </div>
    </aside>
  );
}

function Actions({ diagram, nodes, node, actions }) {
  const isGroup = node && kindOf(diagram.type, node.kind)?.container;
  return (
    <div className="flex flex-wrap gap-2 border-t border-line pt-4">
      {node && TYPES[diagram.type].tree && <Button variant="secondary" onClick={() => actions.addBranch(node.id)}><CornerDownRight aria-hidden className="size-4" />{text.addChild}</Button>}
      {nodes.length > 0 && <Button variant="secondary" onClick={actions.duplicate}><Copy aria-hidden className="size-4" />{text.duplicate}</Button>}
      {nodes.length > 0 && containerKind(diagram.type) && !isGroup && <Button variant="secondary" onClick={actions.group}><Group aria-hidden className="size-4" />{text.group}</Button>}
      {isGroup && <Button variant="secondary" onClick={actions.ungroup}><Ungroup aria-hidden className="size-4" />{text.ungroup}</Button>}
      <Button variant="secondary" onClick={actions.remove}><Trash2 aria-hidden className="size-4" />{text.remove}</Button>
    </div>
  );
}

/** Campos das propriedades de um nó ou conexão, vindos do registro do tipo. */
function PropFields({ fields, item, operation }) {
  const { store, editable } = useEditor();
  const change = (key, value) =>
    store.commit([{ op: operation, id: item.id, patch: { props: { [key]: value === "" ? null : value } } }], { merge: `${item.id}:${key}` });
  return fields.map(({ key, input, options }) =>
    input === "select" ? (
      <SelectField
        key={key}
        label={t.diagram.fields[key]}
        value={item.props[key] ?? options[0]}
        disabled={!editable}
        options={options.map((option) => [option, t.diagram.fields[option]])}
        onChange={(event) => change(key, event.target.value)}
      />
    ) : (
      <Field
        key={key}
        label={t.diagram.fields[key]}
        value={item.props[key] ?? ""}
        readOnly={!editable}
        multiline={input === "multiline"}
        maxLength={input === "multiline" ? 2000 : 80}
        onChange={(event) => change(key, event.target.value)}
      />
    ),
  );
}

function LabelField({ item, operation }) {
  const { store, editable } = useEditor();
  return (
    <Field
      label={text.label}
      value={item.label}
      readOnly={!editable}
      maxLength={LABEL_MAX}
      onChange={(event) => store.commit([{ op: operation, id: item.id, patch: { label: event.target.value } }], { merge: `${item.id}:label` })}
    />
  );
}

function NodePanel({ node, diagram, onEditRules }) {
  const { store, editable, diagrams, diagramHref } = useEditor();
  const type = TYPES[diagram.type];
  const definition = kindOf(diagram.type, node.kind);
  // Trocar entre grupo e nó comum mudaria o que ele contém.
  const kinds = Object.entries(type.kinds).filter(([, { container }]) => Boolean(container) === Boolean(definition.container));
  const missing = node.linkedDiagramId && !diagrams.some(({ id }) => id === node.linkedDiagramId);
  const update = (patch) => store.commit([{ op: "node.update", id: node.id, patch }]);
  const column = type.ordered ? orderedParticipants(diagram).findIndex(({ id }) => id === node.id) : -1;
  const shift = (by) => store.commit(moveParticipant(diagram, node.id, (column + by) * COLUMN));

  return (
    <>
      <LabelField item={node} operation="node.update" />
      {kinds.length > 1 && (
        <SelectField
          label={text.kind}
          value={node.kind}
          disabled={!editable}
          options={kinds.map(([kind]) => [kind, t.diagram.kinds[kind]])}
          onChange={(event) => update({ kind: event.target.value })}
        />
      )}
      <PropFields fields={type.nodeFields} item={node} operation="node.update" />
      {type.simulated && !definition.container && <RulesSummary {...{ diagram, node, editable }} onEdit={onEditRules} />}
      <div className="grid gap-2">
        <SelectField
          label={text.linked}
          value={node.linkedDiagramId ?? ""}
          disabled={!editable}
          options={[["", text.noLinked], ...(missing ? [[node.linkedDiagramId, text.missingLinked]] : []), ...diagrams.map(({ id, name }) => [id, name])]}
          onChange={(event) => update({ linkedDiagramId: event.target.value || null })}
        />
        {node.linkedDiagramId && !missing && (
          <Link href={diagramHref(node.linkedDiagramId)} className="justify-self-start font-medium text-accent-ink underline underline-offset-4">{text.openLinked}</Link>
        )}
      </div>
      {type.ordered && editable && (
        <div className="flex gap-2">
          <IconButton variant="secondary" label={text.moveLeft} icon={ArrowLeft} disabled={column === 0} onClick={() => shift(-1)} />
          <IconButton variant="secondary" label={text.moveRight} icon={ArrowRight} disabled={column === diagram.nodes.length - 1} onClick={() => shift(1)} />
        </div>
      )}
      <Connections node={node} diagram={diagram} />
    </>
  );
}

/** Entradas e saídas do nó. Também é o caminho para conectar sem mouse. */
function Connections({ node, diagram }) {
  const { store, editable } = useEditor();
  const [target, setTarget] = useState("");
  const byId = new Map(diagram.nodes.map((other) => [other.id, other]));
  const definition = kindOf(diagram.type, node.kind);
  const candidates = diagram.nodes.filter((other) => !connectionProblem(diagram, { source: node.id, target: other.id }));
  const chosen = candidates.some(({ id }) => id === target) ? target : "";
  const lists = [
    [text.inputs, text.noInputs, diagram.edges.filter((edge) => edge.target === node.id), "source", definition.incoming],
    [text.outputs, text.noOutputs, diagram.edges.filter((edge) => edge.source === node.id), "target", definition.outgoing],
  ];
  return (
    <>
      {lists.filter(([, , , , allowed]) => allowed !== false).map(([title, empty, edges, end]) => (
        <section key={title}>
          <h3 className="font-medium">{title}</h3>
          {edges.length === 0 && <p className="text-sm text-ink-soft">{empty}</p>}
          <ul className="mt-1.5 grid grid-cols-[minmax(0,1fr)] gap-1.5">
            {edges.map((edge) => (
              <ConnectionRow key={edge.id} edge={edge} other={nameOf(byId.get(edge[end]))} />
            ))}
          </ul>
        </section>
      ))}
      {editable && definition.outgoing !== false && candidates.length > 0 && (
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (chosen) store.connect(node.id, chosen);
            setTarget("");
          }}
        >
          <SelectField
            className="min-w-0 flex-1"
            label={text.connectTo}
            value={chosen}
            options={[["", text.choose], ...candidates.map((other) => [other.id, nameOf(other)])]}
            onChange={(event) => setTarget(event.target.value)}
          />
          <Button type="submit" variant="secondary" disabled={!chosen}>{text.connect}</Button>
        </form>
      )}
    </>
  );
}

function ConnectionRow({ edge, other }) {
  const { store, editable } = useEditor();
  const id = useId();
  return (
    <li className="flex min-w-0 items-center gap-1 rounded-control border border-line bg-canvas pl-2">
      <button type="button" className="max-w-[45%] shrink-0 truncate py-1.5 text-left underline-offset-4 hover:underline" onClick={() => store.select({ edges: [edge.id] })}>{other}</button>
      <input
        id={id}
        aria-label={text.connectionLabel(other)}
        placeholder={text.label}
        value={edge.label}
        readOnly={!editable}
        maxLength={LABEL_MAX}
        className="h-8 min-w-0 flex-1 rounded-control bg-transparent px-1.5 placeholder:text-ink-soft"
        onChange={(event) => store.commit([{ op: "edge.update", id: edge.id, patch: { label: event.target.value } }], { merge: `${edge.id}:label` })}
      />
      {editable && <IconButton label={text.removeConnection(other)} icon={X} side="left" onClick={() => store.commit([{ op: "edge.remove", id: edge.id }])} />}
    </li>
  );
}

function EdgePanel({ edge, diagram, onEditRules }) {
  const { store, editable } = useEditor();
  const type = TYPES[diagram.type];
  const byId = new Map(diagram.nodes.map((node) => [node.id, node]));
  const index = type.ordered ? orderedMessages(diagram).findIndex(({ id }) => id === edge.id) : -1;
  const rule = describeEdgeRule(edge.behavior);
  const reversed = { id: edge.id, source: edge.target, target: edge.source };
  return (
    <>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-ink-soft">{text.from}</dt><dd className="truncate">{nameOf(byId.get(edge.source))}</dd>
        <dt className="text-ink-soft">{text.to}</dt><dd className="truncate">{nameOf(byId.get(edge.target))}</dd>
      </dl>
      <LabelField item={edge} operation="edge.update" />
      <PropFields fields={type.edgeFields} item={edge} operation="edge.update" />
      {type.simulated && (editable || rule) && (
        <section className="grid gap-2">
          <h3 className="font-medium">{t.simulation.rules.when}</h3>
          <p className="text-sm break-words text-ink-soft">{rule || t.simulation.rules.modes.always}</p>
          <Button variant="secondary" className="justify-self-start" onClick={onEditRules}>{editable ? t.simulation.rules.edit : t.simulation.rules.view}</Button>
        </section>
      )}
      {editable && (
        <div className="flex gap-2">
          {type.ordered && (
            <>
              <IconButton variant="secondary" label={text.moveUp} icon={ArrowUp} disabled={index === 0} onClick={() => store.commit(moveMessage(diagram, edge.id, index - 1))} />
              <IconButton variant="secondary" label={text.moveDown} icon={ArrowDown} disabled={index === diagram.edges.length - 1} onClick={() => store.commit(moveMessage(diagram, edge.id, index + 1))} />
            </>
          )}
          {!connectionProblem(diagram, reversed) && edge.source !== edge.target && (
            <Button variant="secondary" onClick={() => store.commit([{ op: "edge.update", id: edge.id, patch: { source: edge.target, target: edge.source } }])}>
              <ArrowUpDown aria-hidden className="size-4" />{text.reverse}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

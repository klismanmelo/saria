"use client";

import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useId, useState } from "react";
import { describeEdgeRule, describeNodeRules, localNumbers, namesOf } from "../explain.js";
import { SelectCell, TextCell, ValueCell } from "./written-value.jsx";
import { Button } from "#src/components/ui/button.jsx";
import { Dialog } from "#src/components/ui/dialog.jsx";
import { IconButton } from "#src/components/ui/icon-button.jsx";
import { Notice } from "#src/components/ui/notice.jsx";
import { NO_OPERAND, readEdgeRules, readNodeRules, setEdgeRules, setNodeRules, writeEdgeRules, writeNodeRules } from "#src/domain/simulation/contract.js";
import { END, START, exitsOf, knownFields } from "#src/domain/simulation/flow.js";
import { OPERATORS, OPERATOR_ARITY, TRANSFORMS, TRANSFORM_ARITY, VALUE_TYPES } from "#src/domain/simulation/schema.js";
import { t } from "#src/messages/pt-br.js";

const text = t.simulation.rules;
const VALUE_KINDS = [...VALUE_TYPES, "field"].map((kind) => [kind, t.simulation.types[kind]]);
const TYPE_OPTIONS = VALUE_TYPES.map((type) => [type, t.simulation.types[type]]);
const BLANK = { kind: "text", value: "" };
const newCondition = () => ({ field: "", op: "eq", value: BLANK, up_to: NO_OPERAND });

/** Regras de uma etapa em palavras, com o caminho para editar. */
export function RulesSummary({ diagram, node, editable, onEdit }) {
  const nameOf = namesOf(diagram);
  const { conditional, fallback, failure } = exitsOf(diagram, node.id);
  const paths = [...conditional, ...(conditional.length ? fallback : []), ...failure].map(({ target, behavior }) =>
    `${text.summary.path} ${nameOf(target)} ${describeEdgeRule(behavior) || text.otherwise}`,
  );
  const lines = [...describeNodeRules(node.behavior), ...paths];
  return (
    <section className="grid gap-2">
      <h3 className="font-medium">{text.title}</h3>
      {lines.length === 0 ? <p className="text-sm text-ink-soft">{text.empty}</p> : (
        <ul className="grid gap-1 text-sm break-words">{lines.map((line, i) => <li key={i} className="border-l-2 border-line pl-2">{line}</li>)}</ul>
      )}
      {(editable || lines.length > 0) && <Button variant="secondary" className="justify-self-start" onClick={onEdit}>{editable ? text.edit : text.view}</Button>}
    </section>
  );
}

/** Tudo o que a etapa espera, confere, produz e por onde segue. Só vale ao salvar. */
export function RulesDialog({ diagram, nodeId, editable, onSave, onClose }) {
  const node = diagram.nodes.find(({ id }) => id === nodeId);
  if (!node) return null;
  return (
    <Dialog open onOpenChange={onClose} title={text.titleOf(namesOf(diagram)(nodeId))} wide>
      <RulesForm {...{ diagram, node, editable, onSave, onClose }} />
    </Dialog>
  );
}

const modeOf = (edge) => (edge.behavior?.on === "failure" ? "failure" : edge.behavior?.when ? "condition" : "always");

function draftOf(diagram, node) {
  const { conditional, fallback, failure } = exitsOf(diagram, node.id);
  return {
    ...writeNodeRules(node.behavior, localNumbers),
    paths: [...conditional, ...fallback, ...failure].map((edge) => {
      const { match, conditions } = writeEdgeRules(edge.behavior, localNumbers);
      return { id: edge.id, target: edge.target, label: edge.label, mode: modeOf(edge), match, conditions };
    }),
  };
}

/** Lê o formulário inteiro. Os problemas vêm com o caminho do campo. */
function readDraft({ paths, ...written }) {
  const own = readNodeRules(written, localNumbers);
  const issues = new Map(own.issues.map(({ path, code }) => [path, code]));
  let order = 0;
  const edges = paths.map(({ id, mode, match, conditions }, i) => {
    if (mode === "condition" && conditions.length === 0) issues.set(`paths.${i}.conditions`, "CONDITIONS");
    const read = readEdgeRules(
      { on: mode === "failure" ? "failure" : "success", order: mode === "condition" ? order++ : 0, match, conditions: mode === "condition" ? conditions : [] },
      localNumbers,
    );
    for (const { path, code } of read.issues) issues.set(`paths.${i}.${path}`, code);
    return { id, behavior: read.value };
  });
  return { behavior: own.value, edges, issues };
}

function RulesForm({ diagram, node, editable, onSave, onClose }) {
  const [draft, setDraft] = useState(() => draftOf(diagram, node));
  const [tried, setTried] = useState(false);
  const fieldsId = useId();
  const nameOf = namesOf(diagram);
  const isStart = node.kind === START;

  const types = knownFields(diagram);
  for (const { name, type } of draft.inputs) if (name) types.set(name, type);
  for (const { target } of draft.transforms) if (target && !types.has(target)) types.set(target, null);

  const read = readDraft(draft);
  const errorAt = (path) => (tried && read.issues.has(path) ? text.issues[read.issues.get(path)] : undefined);

  /** Lista editável do rascunho, com o caminho dos erros. */
  const listOf = (key) => ({
    items: draft[key],
    set: (i, patch) => setDraft((current) => ({ ...current, [key]: current[key].map((item, j) => (j === i ? { ...item, ...patch } : item)) })),
    add: (item) => setDraft((current) => ({ ...current, [key]: [...current[key], item] })),
    remove: (i) => setDraft((current) => ({ ...current, [key]: current[key].filter((_, j) => j !== i) })),
  });
  const [inputs, validations, transforms, paths] = ["inputs", "validations", "transforms", "paths"].map(listOf);
  const shared = { types, fieldsId, errorAt };

  function save(event) {
    event.preventDefault();
    setTried(true);
    if (read.issues.size || !read.behavior) return;
    onSave([...setNodeRules(diagram, node.id, read.behavior), ...read.edges.flatMap(({ id, behavior }) => (behavior ? setEdgeRules(diagram, id, behavior) : []))]);
  }

  return (
    <form method="post" noValidate onSubmit={save}>
      <datalist id={fieldsId}>{[...types.keys()].sort().map((name) => <option key={name} value={name} />)}</datalist>
      <fieldset disabled={!editable} className="grid min-w-0 gap-6">
        <Section title={text.inputs} hint={isStart ? text.startInputsHint : text.inputsHint} error={errorAt("inputs")}>
          {inputs.items.map((input, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,10rem)_auto_auto] items-start gap-2 max-sm:grid-cols-[minmax(0,1fr)_auto]">
              <TextCell label={text.name} placeholder={text.namePlaceholder} value={input.name} error={errorAt(`inputs.${i}.name`)} onChange={(name) => inputs.set(i, { name })} className="max-sm:col-span-2" />
              <SelectCell label={text.type} value={input.type} options={TYPE_OPTIONS} onChange={(type) => inputs.set(i, { type })} className="max-sm:col-span-2" />
              <label className="mt-6 flex h-9 items-center gap-2">
                <input type="checkbox" className="size-4.5 accent-[var(--accent)]" checked={input.required} onChange={(event) => inputs.set(i, { required: event.target.checked })} />
                {text.required}
              </label>
              <Remove onClick={() => inputs.remove(i)} what={input.name || text.name} />
            </div>
          ))}
          <Add label={text.addInput} onClick={() => inputs.add({ name: "", type: "text", required: true })} />
        </Section>

        <Section title={text.validations} hint={text.validationsHint} error={errorAt("validations")}>
          {validations.items.map((validation, i) => (
            <Item key={i} title={text.validation(i + 1)} onRemove={() => validations.remove(i)}>
              <Conditions {...shared} rule={validation} path={`validations.${i}`} onChange={(patch) => validations.set(i, patch)} />
              <TextCell label={text.message} placeholder={text.messagePlaceholder} maxLength={200} spellCheck value={validation.message} error={errorAt(`validations.${i}.message`)} onChange={(message) => validations.set(i, { message })} />
            </Item>
          ))}
          <Add label={text.addValidation} onClick={() => validations.add({ match: "all", conditions: [newCondition()], message: "" })} />
        </Section>

        <Section title={text.transforms} hint={text.transformsHint} error={errorAt("transforms")}>
          {transforms.items.map((transform, i) => (
            <Transform key={i} {...shared} {...{ transform, i }} onChange={(patch) => transforms.set(i, patch)} onRemove={() => transforms.remove(i)} />
          ))}
          <Add label={text.addTransform} onClick={() => transforms.add({ target: "", op: "set", a: BLANK, b: NO_OPERAND })} />
        </Section>

        {node.kind !== END && (
          <Section title={text.paths} hint={paths.items.length > 1 ? text.pathsHint : paths.items.length ? undefined : text.noPaths}>
            {paths.items.map((path, i) => {
              const move = (by) => setDraft((current) => {
                const next = [...current.paths];
                next.splice(i + by, 0, ...next.splice(i, 1));
                return { ...current, paths: next };
              });
              return (
                <Item
                  key={path.id}
                  title={`${t.simulation.pathTo(nameOf(path.target))}${path.label ? ` (${path.label})` : ""}`}
                  actions={path.mode === "condition" && paths.items.length > 1 && (
                    <>
                      <IconButton label={text.moveUp} icon={ArrowUp} disabled={i === 0} onClick={() => move(-1)} />
                      <IconButton label={text.moveDown} icon={ArrowDown} disabled={i === paths.items.length - 1} onClick={() => move(1)} />
                    </>
                  )}
                >
                  <SelectCell
                    label={text.when}
                    value={path.mode}
                    options={Object.entries(text.modes).map(([mode, name]) => [mode, mode === "always" && paths.items.length === 1 ? text.onlyMode : name])}
                    onChange={(mode) => paths.set(i, { mode, ...(mode === "condition" && path.conditions.length === 0 && { conditions: [newCondition()] }) })}
                  />
                  {path.mode === "condition" && <Conditions {...shared} rule={path} path={`paths.${i}.conditions`} onChange={(patch) => paths.set(i, patch)} />}
                </Item>
              );
            })}
          </Section>
        )}
      </fieldset>
      {editable && (
        <div className="sticky -bottom-6 -mx-6 mt-6 -mb-6 grid gap-3 border-t border-line bg-panel px-6 py-4">
          {tried && read.issues.size > 0 && <Notice tone="error">{text.invalid}</Notice>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>{t.common.cancel}</Button>
            <Button type="submit">{text.save}</Button>
          </div>
        </div>
      )}
    </form>
  );
}

const Section = ({ title, hint, error, children }) => (
  <section aria-label={title} className="grid grid-cols-[minmax(0,1fr)] gap-3 border-t border-line pt-4 first:border-t-0 first:pt-0">
    <div>
      <h3 className="font-semibold">{title}</h3>
      {hint && <p className="text-sm text-ink-soft">{hint}</p>}
      {error && <p className="text-sm text-removed">{error}</p>}
    </div>
    {children}
  </section>
);

const Item = ({ title, actions, onRemove, children }) => (
  <div role="group" aria-label={title} className="grid grid-cols-[minmax(0,1fr)] gap-3 border-l-2 border-control pl-3">
    <div className="flex min-h-9 items-center justify-between gap-2">
      <h4 className="min-w-0 font-medium break-words">{title}</h4>
      <div className="flex shrink-0">{actions}{onRemove && <IconButton label={`${text.remove}: ${title}`} icon={X} side="left" onClick={onRemove} />}</div>
    </div>
    {children}
  </div>
);

const Add = ({ label, onClick }) => (
  <Button variant="ghost" className="justify-self-start px-2" onClick={onClick}><Plus aria-hidden className="size-4" />{label}</Button>
);
const Remove = ({ what, onClick }) => <div className="mt-6"><IconButton label={`${text.remove}: ${what}`} icon={X} side="left" onClick={onClick} /></div>;

/** Uma ou mais condições, todas ou qualquer uma. */
function Conditions({ rule, path, types, fieldsId, errorAt, onChange }) {
  const { match, conditions } = rule;
  const set = (i, patch) => onChange({ conditions: conditions.map((item, j) => (j === i ? { ...item, ...patch } : item)) });
  /** Acompanha o tipo do campo enquanto não há valor digitado. */
  const setField = (i, field) => {
    const { op, value } = conditions[i];
    const type = types.get(field);
    set(i, { field, ...(type && !value.value && op !== "in" && { value: { kind: type === "list" ? "text" : type, value: "" } }) });
  };
  const setOperator = (i, op) => {
    const { value, up_to: upTo } = conditions[i];
    const first = op === "in" && !value.value ? { kind: "list", value: "" } : value.kind === "none" ? BLANK : value;
    set(i, { op, value: first, ...(OPERATOR_ARITY[op] > 1 && upTo.kind === "none" && { up_to: { kind: first.kind, value: "" } }) });
  };
  return (
    <>
      {conditions.length > 1 && (
        <SelectCell label={text.match} value={match} options={Object.entries(text.matches)} onChange={(next) => onChange({ match: next })} className="max-w-xs" />
      )}
      {errorAt(path) && <p className="text-sm text-removed">{errorAt(path)}</p>}
      {conditions.map(({ field, op, value, up_to: upTo }, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <div className="grid gap-2 sm:grid-cols-4">
            <TextCell label={text.name} placeholder={text.namePlaceholder} list={fieldsId} value={field} error={errorAt(`${path}.${i}.field`)} onChange={(next) => setField(i, next)} />
            <SelectCell label={text.operator} value={op} options={OPERATORS.map((key) => [key, t.simulation.operators[key]])} onChange={(next) => setOperator(i, next)} />
            {OPERATOR_ARITY[op] > 0 && <OperandCells {...{ fieldsId }} label={text.value} typeLabel={text.valueType} operand={value} error={errorAt(`${path}.${i}.value`)} onChange={(next) => set(i, { value: next })} />}
            {OPERATOR_ARITY[op] > 1 && <OperandCells {...{ fieldsId }} label={text.upTo} typeLabel={text.upToType} operand={upTo} error={errorAt(`${path}.${i}.up_to`)} onChange={(next) => set(i, { up_to: next })} className="sm:col-start-3" />}
          </div>
          <Remove onClick={() => onChange({ conditions: conditions.filter((_, j) => j !== i) })} what={field || text.name} />
        </div>
      ))}
      <Add label={text.addCondition} onClick={() => onChange({ conditions: [...conditions, newCondition()] })} />
    </>
  );
}

function OperandCells({ label, typeLabel, operand, error, fieldsId, onChange, className }) {
  const kind = operand.kind === "none" ? "text" : operand.kind;
  return (
    <>
      <SelectCell label={typeLabel} value={kind} options={VALUE_KINDS} onChange={(next) => onChange({ kind: next, value: next === "boolean" || next === "date" || kind === "boolean" ? "" : operand.value })} className={className} />
      <ValueCell label={label} kind={kind} fields={fieldsId} value={operand.value} error={error} onChange={(value) => onChange({ kind, value })} />
    </>
  );
}

function Transform({ transform: { target, op, a, b }, i, fieldsId, errorAt, onChange, onRemove }) {
  const arity = TRANSFORM_ARITY[op];
  /** Contas começam com números; o que já foi digitado fica. */
  const setOperation = (next) => {
    const kind = ["set", "concat", "remove"].includes(next) ? "text" : "number";
    const fresh = (operand) => (operand.value ? operand : { kind, value: "" });
    onChange({ op: next, a: TRANSFORM_ARITY[next] > 0 ? fresh(a) : NO_OPERAND, b: TRANSFORM_ARITY[next] > 1 ? fresh(b) : NO_OPERAND });
  };
  return (
    <Item title={text.transform(i + 1)} onRemove={onRemove}>
      <div className="grid gap-2 sm:grid-cols-4">
        <TextCell label={text.name} placeholder={text.namePlaceholder} list={fieldsId} value={target} error={errorAt(`transforms.${i}.target`)} onChange={(next) => onChange({ target: next })} />
        <SelectCell label={text.operation} value={op} options={TRANSFORMS.map((key) => [key, t.simulation.transforms[key]])} onChange={setOperation} />
        {arity > 0 && <OperandCells {...{ fieldsId }} label={text.firstValue} typeLabel={text.valueType} operand={a} error={errorAt(`transforms.${i}.a`)} onChange={(next) => onChange({ a: next })} />}
        {arity > 1 && <OperandCells {...{ fieldsId }} label={op === "round" ? text.decimals : text.secondValue} typeLabel={text.secondType} operand={b} error={errorAt(`transforms.${i}.b`)} onChange={(next) => onChange({ b: next })} className="sm:col-start-3" />}
      </div>
    </Item>
  );
}

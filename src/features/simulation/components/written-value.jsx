"use client";

import { useId } from "react";
import { cn } from "#src/lib/cn.js";
import { t } from "#src/messages/pt-br.js";

const text = t.simulation;
const box = "h-9 w-full min-w-0 rounded-control border border-control bg-canvas px-2.5 text-ink aria-invalid:border-removed";

/** Controle compacto com rótulo e erro, para formulários com muitas linhas. */
export function Cell({ label, error, hint, className, children }) {
  const id = useId();
  return (
    <div className={cn("grid min-w-0 content-start gap-1", className)}>
      <label htmlFor={id} className="truncate text-sm text-ink-soft">{label}</label>
      {children({ id, className: box, "aria-invalid": error ? true : undefined, "aria-describedby": error || hint ? `${id}-note` : undefined })}
      {(error || hint) && <p id={`${id}-note`} className={cn("text-sm", error ? "text-removed" : "text-ink-soft")}>{error || hint}</p>}
    </div>
  );
}

export function SelectCell({ options, value, onChange, ...cell }) {
  return (
    <Cell {...cell}>
      {(props) => (
        <select {...props} value={value} onChange={(event) => onChange(event.target.value)}>
          {options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
      )}
    </Cell>
  );
}

export function TextCell({ value, onChange, ...cell }) {
  const { label, error, hint, className, ...input } = cell;
  return (
    <Cell {...{ label, error, hint, className }}>
      {(props) => <input autoComplete="off" spellCheck={false} {...props} {...input} value={value} onChange={(event) => onChange(event.target.value)} />}
    </Cell>
  );
}

/** Um valor escrito, com o controle certo para o tipo. `fields` é o id da lista de campos conhecidos. */
export function ValueCell({ kind, fields, blank, ...cell }) {
  if (kind === "boolean") return <SelectCell {...cell} options={[["", blank ?? ""], ["true", text.yes], ["false", text.no]]} />;
  if (kind === "date") return <TextCell {...cell} type="date" />;
  const placeholder = { number: text.rules.numberPlaceholder, list: text.rules.listPlaceholder, field: text.rules.namePlaceholder }[kind];
  return (
    <TextCell
      {...cell}
      hint={cell.hint ?? (kind === "list" ? text.listHint : undefined)}
      placeholder={placeholder}
      inputMode={kind === "number" ? "decimal" : undefined}
      list={kind === "field" ? fields : undefined}
      maxLength={2000}
    />
  );
}

"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * Data no fuso de quem lê. O servidor não conhece esse fuso, então a primeira
 * versão usa o de Brasília e o navegador corrige em seguida.
 */
export function DateTime({ value, time = false }) {
  const timeZone = useSyncExternalStore(
    subscribe,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => "America/Sao_Paulo",
  );
  const format = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "medium",
    timeStyle: time ? "short" : undefined,
    timeZone,
  });
  const date = new Date(value);
  return <time dateTime={date.toISOString()}>{format.format(date)}</time>;
}

"use client";

import { useState } from "react";
import { Button } from "#src/components/ui/button.jsx";
import { Dialog } from "#src/components/ui/dialog.jsx";
import { EmptyState } from "#src/components/ui/empty-state.jsx";
import { Field } from "#src/components/ui/field.jsx";
import { Notice } from "#src/components/ui/notice.jsx";
import { Skeleton } from "#src/components/ui/skeleton.jsx";
import { useToast } from "#src/components/ui/toast.jsx";

const colors = [
  ["canvas", "Área de trabalho"], ["panel", "Painéis"], ["raised", "Menus e realces"], ["line", "Divisórias"],
  ["control", "Contorno de controles"], ["ink", "Texto"], ["ink-soft", "Texto de apoio"], ["accent", "Ação principal e seleção"],
  ["created", "Criado"], ["changed", "Alterado"], ["removed", "Removido e falha"], ["danger", "Ação destrutiva"],
];

const Group = ({ title, children }) => (
  <section className="grid gap-4 border-t border-line py-8">
    <h2 className="text-heading">{title}</h2>
    {children}
  </section>
);

export function DesignSystem() {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  return (
    <div className="max-w-4xl">
      <h1 className="mb-8 text-title">Design system</h1>
      <Group title="Cores">
        <ul className="grid gap-4 sm:grid-cols-3">
          {colors.map(([token, use]) => (
            <li key={token} className="flex items-center gap-3">
              <span aria-hidden className="size-10 rounded-control border border-control" style={{ background: `var(--${token})` }} />
              <span>{token}<span className="block text-sm text-ink-soft">{use}</span></span>
            </li>
          ))}
        </ul>
      </Group>
      <Group title="Tipografia">
        <p className="text-title font-semibold [font-stretch:115%]">Título de página, 28 px</p>
        <p className="text-heading font-semibold [font-stretch:115%]">Título de seção, 18 px</p>
        <p>Texto corrido, 15 px, em Archivo.</p>
        <p className="text-sm text-ink-soft">Texto de apoio, 14 px.</p>
      </Group>
      <Group title="Botões">
        <div className="flex flex-wrap gap-3">
          <Button>Principal</Button>
          <Button variant="secondary">Secundário</Button>
          <Button variant="ghost">Discreto</Button>
          <Button variant="danger">Destrutivo</Button>
          <Button disabled>Indisponível</Button>
          <Button loading>Enviando</Button>
        </div>
      </Group>
      <Group title="Campos">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Com ajuda" hint="Explica o que preencher." />
          <Field label="Com erro" error="Diz o que corrigir." defaultValue="Valor inválido" />
        </div>
      </Group>
      <Group title="Retorno">
        <Notice>Informação que fica na página.</Notice>
        <Notice tone="ok">Ação concluída.</Notice>
        <Notice tone="error">Algo precisa de correção.</Notice>
        <div className="flex gap-3">
          <Button variant="secondary" onClick={() => toast("Alterações salvas")}>Mostrar aviso</Button>
          <Button variant="secondary" onClick={() => setOpen(true)}>Abrir diálogo</Button>
        </div>
        <Skeleton className="h-10 w-72" />
        <Dialog open={open} onOpenChange={setOpen} title="Diálogo" description="O foco fica preso aqui até fechar.">
          <Button onClick={() => setOpen(false)}>Entendi</Button>
        </Dialog>
      </Group>
      <Group title="Estado vazio">
        <EmptyState title="O que fazer primeiro" action={<Button>Ação principal</Button>}>Explica o próximo passo.</EmptyState>
      </Group>
    </div>
  );
}

"use client";

import { DropdownMenu as Primitive } from "radix-ui";

export function Menu({ trigger, children, ...props }) {
  return (
    <Primitive.Root>
      <Primitive.Trigger asChild>{trigger}</Primitive.Trigger>
      <Primitive.Portal>
        <Primitive.Content
          sideOffset={6}
          collisionPadding={8}
          className="z-50 min-w-52 rounded-panel border border-line bg-raised p-1 shadow-float"
          {...props}
        >
          {children}
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}

export function MenuItem({ icon: Icon, children, ...props }) {
  return (
    <Primitive.Item
      className="flex h-9 items-center gap-2.5 rounded-control px-2.5 outline-none data-[highlighted]:bg-canvas"
      {...props}
    >
      {Icon && <Icon aria-hidden className="size-4 text-ink-soft" />}
      {children}
    </Primitive.Item>
  );
}

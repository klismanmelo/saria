export function EmptyState({ title, children, action }) {
  return (
    <div className="grid max-w-md justify-items-start gap-3 py-10">
      <h2 className="text-heading">{title}</h2>
      <p className="text-ink-soft">{children}</p>
      {action}
    </div>
  );
}

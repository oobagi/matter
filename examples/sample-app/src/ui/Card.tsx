import type { ReactNode } from "react";

export function Card({ title, body, children, footer }: { title: string; body: string; children?: ReactNode; footer?: ReactNode }) {
  return (
    <section className="flex w-full flex-col gap-3 rounded-card bg-card p-5 ring-1 ring-line">
      <div>
        <h3 className="text-base font-semibold">{title}</h3>
        <p className="text-sm text-ink/65">{body}</p>
      </div>
      {children}
      {footer && <div className="flex items-center justify-end gap-2 border-t border-line pt-3">{footer}</div>}
    </section>
  );
}

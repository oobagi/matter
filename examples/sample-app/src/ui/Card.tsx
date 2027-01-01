import type { ReactNode } from "react";

/** `grow` takes the room that is left in the stack the card is in. */
export function Card({ title, body, grow = false, children, footer }: { title: string; body: string; grow?: boolean; children?: ReactNode; footer?: ReactNode }) {
  return (
    <section className={`flex w-full flex-col gap-3 rounded-card bg-card p-5 ring-1 ring-line ${grow ? "min-h-0 min-w-0 flex-1" : ""}`}>
      <div>
        <h3 className="text-base font-semibold">{title}</h3>
        <p className="text-sm text-ink/65">{body}</p>
      </div>
      {children}
      {footer && <div className="flex items-center justify-end gap-2 border-t border-line pt-3">{footer}</div>}
    </section>
  );
}

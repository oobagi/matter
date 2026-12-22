import type { ReactNode } from "react";

export function Card({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <section className="flex w-full flex-col gap-3 rounded-2xl bg-white p-5 ring-1 ring-ink/10">
      <div>
        <h3 className="text-base font-semibold">{title}</h3>
        <p className="text-sm text-ink/65">{body}</p>
      </div>
      {children}
    </section>
  );
}

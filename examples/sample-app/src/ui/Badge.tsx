import type { ReactNode } from "react";

const TONES = {
  neutral: "bg-ink/8 text-ink",
  good: "bg-emerald-100 text-emerald-800",
  warning: "bg-amber-100 text-amber-800",
};

export function Badge({ tone = "neutral", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={`inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>;
}

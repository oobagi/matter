import type { ReactNode } from "react";

type Tone = "neutral" | "good" | "danger";

const tones: Record<Tone, string> = {
  neutral: "bg-wash text-muted border-line",
  good: "bg-good/10 text-good border-good/20",
  danger: "bg-danger/10 text-danger border-danger/20",
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex h-6 items-center rounded-full border px-2 text-xs font-medium ${tones[tone]}`}>
      {children}
    </span>
  );
}

import type { ReactNode } from "react";

const VARIANTS = {
  title: "text-2xl font-semibold tracking-tight",
  heading: "text-base font-semibold",
  body: "text-[15px]",
  small: "text-sm",
};
const TONES = { default: "text-ink", muted: "text-ink/65", brand: "text-brand" };
const TAGS = { title: "h1", heading: "h2", body: "p", small: "p" } as const;

interface TextProps {
  variant?: keyof typeof VARIANTS;
  tone?: keyof typeof TONES;
  children?: ReactNode;
}

/** Words in one of this app's type styles, so every screen reads the same. */
export function Text({ variant = "body", tone = "default", children }: TextProps) {
  const Tag = TAGS[variant];
  return <Tag className={`${VARIANTS[variant]} ${TONES[tone]}`}>{children}</Tag>;
}

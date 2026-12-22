import type { ReactNode } from "react";

interface ButtonProps {
  kind?: "primary" | "secondary" | "quiet";
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
}

const KINDS = {
  primary: "bg-brand text-white hover:brightness-110",
  secondary: "bg-white text-ink ring-1 ring-ink/15 hover:bg-ink/5",
  quiet: "text-ink hover:bg-ink/8",
};

export function Button({ kind = "primary", disabled = false, onClick, children }: ButtonProps) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={`inline-flex h-9 items-center justify-center rounded-full px-4 text-sm font-medium transition active:scale-[0.97] disabled:opacity-40 ${KINDS[kind]}`}>
      {children}
    </button>
  );
}

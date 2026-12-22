import { Button } from "@/ui/Button";

export function TopBar({ title }: { title: string }) {
  return (
    <header className="flex h-14 w-full items-center justify-between bg-white px-6 ring-1 ring-ink/10">
      <strong className="text-base font-semibold">{title}</strong>
      <nav className="flex items-center gap-1">
        <Button kind="quiet">Inbox</Button>
        <Button kind="quiet">Jobs</Button>
        <Button>New quote</Button>
      </nav>
    </header>
  );
}

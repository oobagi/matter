import { Button } from "@/ui/Button";

/** The box a reply is written in. It has no size of its own: it takes the room it is given. */
export function Composer({ placeholder }: { placeholder: string }) {
  return (
    <div className="flex h-full min-h-28 w-full flex-col gap-2 rounded-card bg-card p-3 ring-1 ring-line">
      <textarea placeholder={placeholder} className="min-h-0 w-full flex-1 resize-none bg-transparent px-1 text-sm outline-none placeholder:text-ink/45" />
      <div className="flex justify-end">
        <Button>Send</Button>
      </div>
    </div>
  );
}

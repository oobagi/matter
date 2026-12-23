import { useRef } from "react";
import { Button } from "./Button";

/** A button that asks before it acts. The question is the browser's own modal dialog, in the middle of the window with the page dimmed behind it. */
export function ConfirmDialog({ label, title, body }: { label: string; title: string; body: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();
  return (
    <>
      <Button kind="secondary" onClick={() => dialog.current?.showModal()}>
        {label}
      </Button>
      <dialog ref={dialog} aria-label={title} className="m-auto w-[480px] max-w-[calc(100vw-32px)] rounded-card bg-card p-6 text-ink shadow-xl ring-1 ring-line backdrop:bg-black/40">
        <h3 className="text-lg font-semibold">{title}</h3>
        <p className="mt-1 text-sm text-ink/65">{body}</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button kind="quiet" onClick={close}>
            Cancel
          </Button>
          <Button onClick={close}>{label}</Button>
        </div>
      </dialog>
    </>
  );
}

export function Field({ label, placeholder, value, onChange }: { label: string; placeholder?: string; value?: string; onChange?: (value: string) => void }) {
  return (
    <label className="flex w-full flex-col gap-1 text-sm">
      <span className="font-medium">{label}</span>
      <input value={value} placeholder={placeholder} onChange={(event) => onChange?.(event.target.value)} className="h-10 w-full rounded-full bg-white px-4 ring-1 ring-ink/15 outline-none focus:ring-2 focus:ring-brand" />
    </label>
  );
}

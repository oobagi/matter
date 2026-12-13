import { Button } from "../components/button.tsx";
import { Input } from "../components/input.tsx";

export function SignIn({ onSubmit }: { onSubmit?: () => void }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <form
        className="w-full max-w-sm rounded-2xl border border-line bg-surface p-8 shadow-sm"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit?.();
        }}
      >
        <div className="mb-6 flex size-10 items-center justify-center rounded-xl bg-brand text-lg font-semibold text-white">
          T
        </div>
        <h1 className="text-xl font-semibold tracking-tight">Welcome back</h1>
        <p className="mt-1 text-sm text-muted">Sign in to keep your habits on track.</p>
        <div className="mt-6 space-y-4">
          <Input label="Email" type="email" placeholder="you@example.com" autoComplete="email" />
          <Input label="Password" type="password" placeholder="Your password" autoComplete="current-password" />
        </div>
        <Button type="submit" className="mt-6 w-full">
          Sign in
        </Button>
        <p className="mt-4 text-center text-sm text-muted">
          New here? <a className="font-medium text-brand" href="#create">Create an account</a>
        </p>
      </form>
    </main>
  );
}

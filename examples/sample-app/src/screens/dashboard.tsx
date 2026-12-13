import { Badge } from "../components/badge.tsx";
import { Button } from "../components/button.tsx";

export interface Habit {
  id: string;
  name: string;
  streak: number;
  done: boolean;
}

export const sampleHabits: Habit[] = [
  { id: "read", name: "Read 20 pages", streak: 12, done: true },
  { id: "walk", name: "Walk after lunch", streak: 5, done: true },
  { id: "water", name: "Drink 2 liters of water", streak: 0, done: false },
  { id: "sleep", name: "Lights out by 11", streak: 3, done: false },
];

interface DashboardProps {
  habits?: Habit[];
  onSignOut?: () => void;
}

export function Dashboard({ habits = sampleHabits, onSignOut }: DashboardProps) {
  const done = habits.filter((habit) => habit.done).length;
  const best = habits.reduce((longest, habit) => Math.max(longest, habit.streak), 0);

  return (
    <div className="min-h-screen">
      <header className="flex h-14 items-center justify-between border-b border-line bg-surface px-4 sm:px-8">
        <div className="flex items-center gap-2 font-semibold">
          <span className="flex size-7 items-center justify-center rounded-lg bg-brand text-sm text-white">T</span>
          Tally
        </div>
        <Button variant="secondary" onClick={onSignOut}>
          Sign out
        </Button>
      </header>

      <main className="mx-auto max-w-3xl p-4 sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight">Today</h1>
        <p className="mt-1 text-sm text-muted">
          {done} of {habits.length} done. Keep going.
        </p>

        <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Stat label="Done today" value={`${done}/${habits.length}`} />
          <Stat label="Best streak" value={`${best} days`} />
          <Stat label="This week" value="86%" className="col-span-2 sm:col-span-1" />
        </section>

        <ul className="mt-6 divide-y divide-line rounded-2xl border border-line bg-surface">
          {habits.map((habit) => (
            <li key={habit.id} className="flex items-center justify-between gap-3 p-4">
              <div>
                <p className="text-sm font-medium">{habit.name}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {habit.streak > 0 ? `${habit.streak} day streak` : "Start a streak today"}
                </p>
              </div>
              {habit.done ? <Badge tone="good">Done</Badge> : <Button variant="secondary">Mark done</Button>}
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}

function Stat({ label, value, className = "" }: { label: string; value: string; className?: string }) {
  return (
    <div className={`rounded-2xl border border-line bg-surface p-4 ${className}`}>
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-xl font-semibold tracking-tight">{value}</p>
    </div>
  );
}

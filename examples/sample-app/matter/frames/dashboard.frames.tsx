import { Dashboard, sampleHabits } from "../../src/screens/dashboard.tsx";

export default { title: "Dashboard" };

export const Desktop = {
  viewport: { width: 1280, height: 800 },
  render: () => <Dashboard />,
};

export const Mobile = {
  viewport: { width: 390, height: 844 },
  render: () => <Dashboard />,
};

export const AllDone = {
  name: "All done",
  viewport: { width: 390, height: 844 },
  render: () => <Dashboard habits={sampleHabits.map((habit) => ({ ...habit, done: true, streak: habit.streak + 1 }))} />,
};

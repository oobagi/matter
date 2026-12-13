import type { ReactNode } from "react";
import { Button } from "../../src/components/button.tsx";

export default { title: "Button" };

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex min-h-screen items-center justify-center gap-3 bg-surface">{children}</div>;
}

export const Primary = {
  viewport: { width: 320, height: 120 },
  render: () => (
    <Centered>
      <Button>Save changes</Button>
    </Centered>
  ),
};

export const Secondary = {
  viewport: { width: 320, height: 120 },
  render: () => (
    <Centered>
      <Button variant="secondary">Cancel</Button>
    </Centered>
  ),
};

export const Danger = {
  viewport: { width: 320, height: 120 },
  render: () => (
    <Centered>
      <Button variant="danger">Delete habit</Button>
      <Button variant="danger" disabled>
        Deleting
      </Button>
    </Centered>
  ),
};

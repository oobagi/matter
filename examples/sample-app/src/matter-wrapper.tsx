// What Matter draws around every component, on a board, in its details and in its tile.
// It is the place for what the app's components need around them to run: a router, a
// query client, a theme provider. This app needs none, so it only passes the component on.
// It draws nothing of its own. What is behind a component in its tile and its details is
// the page's color, or the `background` its definition names (see src/components.tsx).
import type { ReactNode } from "react";

interface WrapperProps {
  children: ReactNode;
  /** The definition exactly as components.tsx wrote it, this app's own fields included. Around a page there is none. */
  definition: Record<string, unknown> | undefined;
  theme?: { name: string; class: string };
  /** On a board, in a component's details, or in its tile in the Components panel. */
  where: "board" | "details" | "tile";
}

export default function MatterWrapper({ children }: WrapperProps) {
  return children;
}

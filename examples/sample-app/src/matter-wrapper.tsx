// What Matter draws around every component, on a board, in its details and in its tile.
// It is the place for what the app's components need around them to run: a router, a
// query client, a theme provider. This app needs none, so it only passes the component on.
// It draws nothing of its own. What is behind a component in its tile and its details is
// the page's color, or the `background` a definition names, when the app writes definitions.
import type { ReactNode } from "react";

interface WrapperProps {
  children: ReactNode;
  /** What Matter knows of the component: its name, its controls and the file it is in. Around a screen there is none. */
  definition: Record<string, unknown> | undefined;
  theme?: { name: string; class: string };
  /** On a board, in a component's details, or in its tile in the Components tab. */
  where: "board" | "details" | "tile";
}

export default function MatterWrapper({ children }: WrapperProps) {
  return children;
}

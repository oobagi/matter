// What Matter draws around every component. It gets the component as `children`, its
// definition exactly as components.tsx wrote it, the theme it is shown in, and where it
// is drawn. Around a page it is drawn once, around everything the page holds, and gets
// no definition.
import type { ReactNode } from "react";

interface WrapperProps {
  children: ReactNode;
  /** `surface` is this app's own field. Matter passes on whatever a definition holds. */
  definition: { surface?: "page" } | undefined;
  theme?: { name: string; class: string };
  /** On a board, in a component's details, or in its tile in the Components panel. */
  where: "board" | "details" | "tile";
}

export default function MatterWrapper({ children, definition, where }: WrapperProps) {
  // On a board a component is only itself: the frame it is put in is the page.
  if (where === "board" || definition?.surface !== "page") return children;
  // In its details and its tile, one that sits on the page is shown on the page's color, so it reads the same in light and dark.
  return <div className="bg-page p-6">{children}</div>;
}

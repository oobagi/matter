// What Matter draws around every component. It gets the component as `children`, its
// definition exactly as components.tsx wrote it, and the theme it is shown in.
import type { ReactNode } from "react";

interface WrapperProps {
  children: ReactNode;
  /** `surface` is this app's own field. Matter passes on whatever a definition holds. */
  definition: { surface?: "page" };
  theme?: { name: string; class: string };
}

export default function MatterWrapper({ children, definition }: WrapperProps) {
  // A component that sits on the page is shown on the page's color, so it reads the same in light and dark.
  if (definition.surface !== "page") return children;
  return <div className="bg-page p-6">{children}</div>;
}

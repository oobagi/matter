import { PanelTop } from "lucide-react";
import { closeDetails } from "../app/details.ts";
import { setPanel } from "../app/sidebar.ts";
import { useStore } from "../app/store.ts";
import { IconButton } from "../ui/index.ts";
import { View } from "./Toolbar.tsx";

/**
 * The line along the top of a phone: the board's name, which shows the panel under it and hides it again, and the
 * view bar. A press anywhere on the name counts, since the button in it covers all of it.
 */
export function TopLine() {
  const name = useStore((state) => state.name);
  // A component's details lie where the panel would be, so while they are open the panel is not in sight.
  const open = useStore((state) => state.panelOpen && state.details === null);
  const unsaved = useStore((state) => Object.keys(state.tokens.edits).length > 0);
  const toggle = () => {
    if (!open) closeDetails();
    setPanel(!open);
  };
  return (
    <div className="m-topline">
      <div className="m-ui m-surface m-toolbar m-name">
        <span className="m-toolbar-name">{name}</span>
        <IconButton size="large" icon={PanelTop} label={open ? "Hide panel" : unsaved ? "Show panel, with unsaved tokens" : "Show panel"} aria-expanded={open} data-unsaved={!open && unsaved} onClick={toggle} />
      </div>
      <View />
    </div>
  );
}

import { Moon, Sun } from "lucide-react";
import type { ComponentProps } from "react";
import type { Theme } from "../../shared/config.ts";
import { NO_THEME } from "../app/page-theme.ts";
import { useStore } from "../app/store.ts";
import { otherTheme } from "../app/themes.ts";
import { IconButton, Menu, MenuItem } from "../ui/index.ts";

const NO_THEMES: readonly Theme[] = [];

interface ThemeButtonProps {
  /** The theme that is showing. */
  theme: Theme | undefined;
  onPick: (name: string) => void;
  size?: ComponentProps<typeof IconButton>["size"];
  tooltipSide?: ComponentProps<typeof IconButton>["tooltipSide"];
  /** Where the list opens, for a project with more than two themes. */
  side?: ComponentProps<typeof Menu>["side"];
  align?: ComponentProps<typeof Menu>["align"];
}

/**
 * The theme something is shown in: a sun for a light one, a moon for a dark
 * one. In a project with two themes a press goes to the other one, and the
 * tooltip names it. With more than two the button opens the list, since one
 * press could not say where it leads. A project with one theme has no button.
 */
export function ThemeButton({ theme, onPick, size, tooltipSide, side, align }: ThemeButtonProps) {
  const themes = useStore((state) => state.info?.themes) ?? NO_THEMES;
  const dark = useStore((state) => state.pageDark[theme?.name ?? NO_THEME] ?? false);
  if (themes.length < 2) return null;
  const icon = dark ? Moon : Sun;
  const shared = { icon, ...(size ? { size } : {}), ...(tooltipSide ? { tooltipSide } : {}) };
  const other = otherTheme(themes, theme);
  if (other) return <IconButton {...shared} label={`Switch to ${other.name}`} onClick={() => onPick(other.name)} />;
  return (
    <Menu {...(side ? { side } : {})} {...(align ? { align } : {})} trigger={(props) => <IconButton {...shared} label="Theme" {...props} />}>
      {themes.map((choice) => (
        <MenuItem key={choice.name} checked={choice === theme} onSelect={() => onPick(choice.name)}>
          {choice.name}
        </MenuItem>
      ))}
    </Menu>
  );
}

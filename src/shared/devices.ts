/**
 * Device presets for a frame's size, and which one a size matches. A short
 * list on purpose: the sizes people design for most, not every device made.
 * Sizes are CSS pixels, upright for phones and tablets.
 */
import type { Size } from "./geometry.ts";

export interface DevicePreset {
  id: string;
  name: string;
  w: number;
  h: number;
}

export const DEVICE_PRESETS: readonly DevicePreset[] = [
  { id: "desktop", name: "Desktop", w: 1440, h: 900 },
  { id: "desktop-hd", name: "Desktop HD", w: 1920, h: 1080 },
  { id: "macbook-air", name: "MacBook Air", w: 1280, h: 832 },
  { id: "ipad", name: "iPad", w: 820, h: 1180 },
  { id: "iphone-17", name: "iPhone 17", w: 402, h: 874 },
  { id: "iphone-17-pro-max", name: "iPhone 17 Pro Max", w: 440, h: 956 },
  { id: "android", name: "Android phone", w: 412, h: 915 },
];

/** The preset with exactly this size, upright or turned on its side. */
export function matchPreset(size: Size): DevicePreset | undefined {
  return DEVICE_PRESETS.find((preset) => (preset.w === size.w && preset.h === size.h) || (preset.w === size.h && preset.h === size.w));
}

function isUpright(preset: DevicePreset): boolean {
  return preset.h > preset.w;
}

/**
 * The size to give a frame when a preset is picked. A phone or tablet that
 * is lying on its side stays on its side, so picking another phone does not
 * stand a landscape design back up.
 */
export function presetSize(preset: DevicePreset, current: Size): Size {
  const from = matchPreset(current);
  const lying = from !== undefined && isUpright(from) && current.w > current.h;
  return lying && isUpright(preset) ? { w: preset.h, h: preset.w } : { w: preset.w, h: preset.h };
}

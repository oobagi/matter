import { describe, expect, it } from "vitest";
import { DEVICE_PRESETS, matchPreset, presetSize } from "../src/shared/devices.ts";

const preset = (id: string) => {
  const found = DEVICE_PRESETS.find((item) => item.id === id);
  if (!found) throw new Error(`No preset ${id}`);
  return found;
};

describe("matchPreset", () => {
  it("finds the preset with exactly this size, upright or on its side", () => {
    expect(matchPreset({ w: 402, h: 874 })?.id).toBe("iphone-17");
    expect(matchPreset({ w: 874, h: 402 })?.id).toBe("iphone-17");
    expect(matchPreset({ w: 1440, h: 900 })?.id).toBe("desktop");
  });

  it("matches nothing for any other size", () => {
    expect(matchPreset({ w: 403, h: 874 })).toBeUndefined();
    expect(matchPreset({ w: 1280, h: 800 })).toBeUndefined();
  });

  it("has no two presets of the same size, so a match is never a guess", () => {
    const sizes = DEVICE_PRESETS.flatMap((item) => [`${item.w}x${item.h}`, `${item.h}x${item.w}`]);
    expect(new Set(sizes).size).toBe(sizes.length);
  });
});

describe("presetSize", () => {
  it("gives the preset's own size", () => {
    expect(presetSize(preset("iphone-17"), { w: 1280, h: 800 })).toEqual({ w: 402, h: 874 });
    expect(presetSize(preset("desktop"), { w: 402, h: 874 })).toEqual({ w: 1440, h: 900 });
  });

  it("keeps a phone that is lying on its side lying on its side", () => {
    expect(presetSize(preset("iphone-17"), { w: 956, h: 440 })).toEqual({ w: 874, h: 402 });
    expect(presetSize(preset("ipad"), { w: 874, h: 402 })).toEqual({ w: 1180, h: 820 });
  });

  it("does not turn a desktop on its side, or stand a phone up from a desktop", () => {
    expect(presetSize(preset("desktop"), { w: 956, h: 440 })).toEqual({ w: 1440, h: 900 });
    expect(presetSize(preset("iphone-17"), { w: 1280, h: 832 })).toEqual({ w: 402, h: 874 });
  });
});

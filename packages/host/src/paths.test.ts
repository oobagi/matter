import { describe, expect, it } from "vitest";
import { humanize } from "./frames/discover.ts";
import { framesFileKey, isFramesFile } from "./paths.ts";

describe("isFramesFile", () => {
  it("accepts frames files inside the frames folder", () => {
    expect(isFramesFile("matter/frames/button.frames.tsx")).toBe(true);
    expect(isFramesFile("matter/frames/auth/sign-in.frames.jsx")).toBe(true);
  });

  it("rejects everything else", () => {
    for (const candidate of [
      "src/button.frames.tsx",
      "matter/frames/button.tsx",
      "matter/frames/../../secrets.frames.tsx",
      "matter/frames/./a.frames.tsx",
      "matter/frames//a.frames.tsx",
      "/etc/passwd",
      "matter/frames/a\\..\\b.frames.tsx",
      "matter/frames/a.frames.tsx?x=1",
    ]) {
      expect(isFramesFile(candidate), candidate).toBe(false);
    }
  });
});

describe("framesFileKey", () => {
  it("drops the folder and the extension", () => {
    expect(framesFileKey("matter/frames/auth/sign-in.frames.tsx")).toBe("auth/sign-in");
  });
});

describe("humanize", () => {
  it("turns identifiers into labels", () => {
    expect(humanize("signInMobile")).toBe("Sign in mobile");
    expect(humanize("sign-in")).toBe("Sign in");
    expect(humanize("HTMLPreview")).toBe("HTML preview");
    expect(humanize("Primary")).toBe("Primary");
  });
});

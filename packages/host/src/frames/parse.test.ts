import { describe, expect, it } from "vitest";
import { parseFramesFile } from "./parse.ts";

const parse = (source: string) => parseFramesFile("example.frames.tsx", source);

describe("parseFramesFile", () => {
  it("reads object frames with a name and viewport", () => {
    const result = parse(`
      import { SignIn } from "../../src/sign-in";
      export default { title: "Sign in" };
      export const Mobile = {
        name: "Phone",
        viewport: { width: 390, height: 844 },
        render: () => <SignIn />,
      };
    `);
    expect(result).toEqual({
      title: "Sign in",
      frames: [{ exportName: "Mobile", name: "Phone", viewport: { width: 390, height: 844 } }],
      errors: [],
    });
  });

  it("treats exported functions, arrows and classes as component frames", () => {
    const result = parse(`
      import { Component } from "react";
      export function Empty() { return <p>Nothing yet</p>; }
      export const Loading = () => <p>Loading</p>;
      export class Legacy extends Component { render() { return null; } }
    `);
    expect(result.frames.map((frame) => frame.exportName)).toEqual(["Empty", "Loading", "Legacy"]);
  });

  it("sees through TypeScript wrappers", () => {
    const result = parse(`
      type Frame = { render: () => unknown; viewport?: { width: number; height: number } };
      export const Wide = ({ viewport: { width: 1440, height: 900 }, render: () => null } satisfies Frame);
    `);
    expect(result.frames).toEqual([{ exportName: "Wide", viewport: { width: 1440, height: 900 } }]);
  });

  it("skips exports that are plainly not frames", () => {
    const result = parse(`
      export const people = ["Ada", "Grace"];
      export const label = "hello";
      export const settings = { dense: true };
      export type Props = { id: string };
      export interface Row { id: string }
      export const Card = { render: () => null };
    `);
    expect(result.frames.map((frame) => frame.exportName)).toEqual(["Card"]);
  });

  it("follows export lists back to local declarations", () => {
    const result = parse(`
      const Dark = { viewport: { width: 800, height: 600 }, render: () => null };
      function Light() { return null; }
      const fixtures = [1, 2, 3];
      export { Dark, Light as Bright, fixtures };
    `);
    expect(result.frames).toEqual([
      { exportName: "Dark", viewport: { width: 800, height: 600 } },
      { exportName: "Bright" },
    ]);
  });

  it("ignores computed or out-of-range viewports", () => {
    const result = parse(`
      const width = 390;
      export const Computed = { viewport: { width, height: 844 }, render: () => null };
      export const Huge = { viewport: { width: 1e9, height: 844 }, render: () => null };
      export const Fraction = { viewport: { width: 390.5, height: 844 }, render: () => null };
    `);
    expect(result.frames).toEqual([
      { exportName: "Computed" },
      { exportName: "Huge" },
      { exportName: "Fraction" },
    ]);
  });

  it("reports syntax errors and returns no frames", () => {
    const result = parse(`export const Broken = { render: () => <div> };`);
    expect(result.frames).toEqual([]);
    expect(result.errors.length).toBeGreaterThan(0);
  });
});

import { parseAstAsync } from "vite";
import { describe, expect, it } from "vitest";
import { readComponents } from "../src/server/props.ts";

const read = async (source: string) => readComponents(await parseAstAsync(source, { lang: "tsx" }));
const only = async (source: string) => (await read(source))[0];

describe("the props of a component, read from its file", () => {
  it("are its controls: words, numbers, switches and choices, starting where the file says", async () => {
    const button = await only(`
      import type { ReactNode } from "react";
      interface ButtonProps {
        kind?: "primary" | "secondary" | "quiet";
        disabled?: boolean;
        size?: number;
        label: string;
        hint?: string;
        onClick?: () => void;
        icon?: ReactNode;
        children: ReactNode;
      }
      export function Button({ kind = "primary", disabled = false, size = 2, label, hint, onClick, icon, children }: ButtonProps) { return <button>{children}</button>; }
    `);
    expect(button).toEqual({
      exported: "Button",
      name: "Button",
      controls: {
        kind: { type: "select", options: ["primary", "secondary", "quiet"], value: "primary" },
        disabled: { type: "toggle", value: false },
        size: { type: "number", value: 2 },
        // Words that must be there start as the prop's name, and words that may be left out start empty.
        label: { type: "text", value: "Label" },
        hint: { type: "text", value: "" },
        // What it holds is words to type, which start as its own name. A handler and another thing to draw are not controls.
        children: { type: "text", value: "Button" },
      },
    });
  });

  it("reads choices from the names of an object and from a list written in the file", async () => {
    const badge = await only(`
      const TONES = { neutral: "a", good: "b", warning: "c" } as const;
      const SIZES = ["small", "large"] as const;
      type Size = (typeof SIZES)[number];
      export function Badge({ tone = "good", size }: { tone?: keyof typeof TONES; size: Size }) { return null; }
    `);
    expect(badge?.controls).toEqual({ tone: { type: "select", options: ["neutral", "good", "warning"], value: "good" }, size: { type: "select", options: ["small", "large"], value: "small" } });
  });

  it("follows a type that is built from others in the file", async () => {
    const card = await only(`
      import type { PropsWithChildren } from "react";
      interface Base { title: string }
      interface Shown extends Base { open?: boolean }
      type CardProps = PropsWithChildren<Shown & { tone?: "plain" | "raised" }>;
      export const Card = (props: CardProps) => null;
    `);
    expect(Object.keys(card?.controls ?? {})).toEqual(["title", "open", "tone", "children"]);
  });

  it("goes by the value a prop starts at when its type is from another file", async () => {
    const field = await only(`
      import type { FieldProps } from "./types";
      export function Field({ label = "Email", rows = 3, wide = true, mode, onChange }: FieldProps) { return null; }
    `);
    expect(field?.controls).toEqual({ label: { type: "text", value: "Email" }, rows: { type: "number", value: 3 }, wide: { type: "toggle", value: true } });
  });

  it("leaves a number that may be left out alone, and starts one that must be there at nothing", async () => {
    const composer = await only(`export function Composer({ height, rows }: { height?: number; rows: number }) { return null; }`);
    expect(composer?.controls).toEqual({ rows: { type: "number", value: 0 } });
  });
});

describe("the components of a file", () => {
  it("gives a list that must be there something to go through, and leaves the rest alone", async () => {
    const menu = await only(`
      type Row = { id: string };
      type Names = readonly string[];
      export function Menu({ items, rows, names, more, tags = [] }: { items: string[]; rows: Array<Row>; names: Names; more?: string[]; tags?: string[] }) { return null; }
    `);
    expect(menu?.controls).toEqual({});
    expect(menu?.given).toEqual({ items: ["One", "Two", "Three"], rows: [], names: ["One", "Two", "Three"] });
    expect((await only(`export function Plain({ label }: { label: string }) { return null; }`))?.given).toBeUndefined();
  });

  it("are found however they are written and exported", async () => {
    const found = await read(`
      import { forwardRef, memo, type FC } from "react";
      function Plain({ a = "x" }: { a?: string }) { return null; }
      const Arrow = ({ on = false }: { on?: boolean }) => null;
      export const Typed: FC<{ label: string }> = ({ label }) => null;
      export const Refd = forwardRef<HTMLDivElement, { tone?: "a" | "b" }>(function Refd({ tone = "b" }, ref) { return null; });
      export const Memoed = memo(Arrow);
      export { Plain, Arrow as Renamed };
      export default Plain;
    `);
    expect(found.map((component) => [component.exported, Object.keys(component.controls)])).toEqual([
      ["Typed", ["label"]],
      ["Refd", ["tone"]],
      ["Memoed", ["on"]],
      ["Plain", ["a"]],
      ["Renamed", ["on"]],
      ["default", ["a"]],
    ]);
    expect(found.find((component) => component.exported === "Refd")?.controls.tone).toEqual({ type: "select", options: ["a", "b"], value: "b" });
    expect(found.find((component) => component.exported === "default")?.name).toBe("Plain");
  });

  it("are not its hooks, its helpers or its values", async () => {
    const found = await read(`
      export const SORTS = ["a", "b"];
      export function useThing() { return 1; }
      export function helper() { return null; }
      export type Props = { a: string };
      export { Other } from "./other";
      export default function () { return null; }
    `);
    expect(found).toEqual([{ exported: "default", controls: {} }]);
  });

  it("are none, and nothing is thrown, for what is not a file", () => {
    expect(readComponents(null)).toEqual([]);
    expect(readComponents({ type: "Program" })).toEqual([]);
    expect(readComponents({ type: "Program", body: [{ type: "ExportNamedDeclaration", declaration: { type: "FunctionDeclaration" } }] })).toEqual([]);
  });
});

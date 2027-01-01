import { createElement, forwardRef, Fragment, memo, type ReactElement, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { capture, type CaptureHost } from "../src/runtime/capture.ts";
import type { PageNode, PageValue } from "../src/shared/page-code.ts";
import type { TreeNode } from "../src/shared/tree.ts";

function Stack(_props: { gap?: string; children?: ReactNode; action?: ReactNode }): ReactNode {
  return null;
}
function Button(_props: Record<string, unknown>): ReactNode {
  return null;
}
function Local(): ReactNode {
  return null;
}
const Fancy = memo(forwardRef<HTMLDivElement, { label?: string }>(function Fancy() {
  return null;
}));
function Item(): ReactNode {
  return null;
}
const Menu = Object.assign(function Menu(_props: { children?: ReactNode }): ReactNode {
  return null;
}, { Item });
function Mail(): ReactNode {
  return null;
}
Mail.displayName = "Mail";

/** Stands in for Matter's own element around a held component. */
function Held(_props: { node: TreeNode }): ReactNode {
  return null;
}

function noop(): void {}
const modules: Record<string, unknown>[] = [{ icons: { Mail }, notAComponent: 3, noop }, { Stack, default: Fancy }, { Button, Menu }, { MailIcon: Mail, Mail, LucideMail: Mail }];
const node = (id: string, component = id): TreeNode => ({ id, component });

function host(drawn: Record<string, ReactNode>): CaptureHost {
  return {
    held: (element: ReactElement) => (element.type === Held ? (element.props as { node: TreeNode }).node : undefined),
    drawn: (tree) => (tree.id in drawn ? { node: drawn[tree.id] } : { problem: `Left out: ${tree.id} could not be drawn.` }),
  };
}
const held = (id: string) => createElement(Held, { key: id, node: node(id) });
const only = (nodes: PageNode[]) => nodes[0] as Extract<PageNode, { kind: "element" }>;
const prop = (element: PageNode, name: string): PageValue | undefined => (element.kind === "element" ? element.props.find(([key]) => key === name)?.[1] : undefined);

describe("capture", () => {
  it("reads what a component drew: the project's component, its props and its children", () => {
    const page = capture([node("a")], modules, host({ a: createElement(Button, { kind: "quiet", disabled: false, count: 2, none: undefined }, "Send ", 3) }));
    expect(page.problems).toEqual([]);
    expect(page.nodes).toEqual([
      {
        kind: "element",
        tag: { name: "Button", module: 2, export: "Button" },
        props: [
          ["kind", { kind: "literal", value: "quiet" }],
          ["disabled", { kind: "literal", value: false }],
          ["count", { kind: "literal", value: 2 }],
        ],
        children: [{ kind: "text", text: "Send 3" }],
      },
    ]);
  });

  it("puts a size Matter set on an element around the component", () => {
    const sized: CaptureHost = { ...host({ a: createElement(Button, null, "Send") }), sized: () => ({ width: "240px", "flex-grow": "0", "flex-shrink": "0", "flex-basis": "auto", height: "auto", "align-self": "stretch" }) };
    const around = only(capture([node("a")], modules, sized).nodes);
    expect(around.tag).toBe("div");
    expect(prop(around, "style")).toEqual({
      kind: "object",
      entries: [
        ["display", { kind: "literal", value: "grid" }],
        ["width", { kind: "literal", value: 240 }],
        ["flexGrow", { kind: "literal", value: 0 }],
        ["flexShrink", { kind: "literal", value: 0 }],
        ["flexBasis", { kind: "literal", value: "auto" }],
        ["alignSelf", { kind: "literal", value: "stretch" }],
      ],
    });
    expect(around.children).toEqual([{ kind: "element", tag: { name: "Button", module: 2, export: "Button" }, props: [], children: [{ kind: "text", text: "Send" }] }]);
    // One with no size of Matter's is only itself.
    expect(only(capture([node("a")], modules, { ...sized, sized: () => undefined }).nodes).tag).toEqual({ name: "Button", module: 2, export: "Button" });
  });

  it("puts what a component holds where it drew it, as children or as a prop", () => {
    const drawn = { stack: createElement(Stack, { gap: "small", action: [held("b2"), held("b3")] }, [held("b1")]), b1: createElement(Button, null, "One"), b2: createElement(Button, null, "Two"), b3: createElement(Button, null, "Three") };
    const stack = only(capture([node("stack")], modules, host(drawn)).nodes);
    expect(stack.children).toEqual([{ kind: "element", tag: { name: "Button", module: 2, export: "Button" }, props: [], children: [{ kind: "text", text: "One" }] }]);
    const action = prop(stack, "action");
    expect(action?.kind).toBe("nodes");
    expect(action?.kind === "nodes" && action.nodes.map((inner) => (inner.kind === "element" ? inner.children : []))).toEqual([[{ kind: "text", text: "Two" }], [{ kind: "text", text: "Three" }]]);
    // Nothing of Matter's own is left, and nothing was given a key.
    expect(JSON.stringify(stack)).not.toMatch(/Held|"key"/);
  });

  it("sees through fragments, and leaves out what draws nothing", () => {
    const drawn = { a: createElement(Fragment, null, null, false, createElement(Button), [createElement(Fragment, { key: "f" }, "x", "y")]) };
    expect(capture([node("a")], modules, host(drawn)).nodes).toEqual([{ kind: "element", tag: { name: "Button", module: 2, export: "Button" }, props: [], children: [] }, { kind: "text", text: "xy" }]);
  });

  it("traces a component to its export: the nearest module, the name it gives itself, a default, a member", () => {
    const drawn = { a: [createElement(Mail), createElement(Fancy, { label: "x" }), createElement(Menu, null, createElement(Menu.Item)), createElement("div", { className: "row" }), createElement(Local)] };
    const [mail, fancy, menu, div, local] = capture([node("a")], modules, host(drawn)).nodes as Extract<PageNode, { kind: "element" }>[];
    // `icons.Mail` comes first, but an export of its own wins, and of its three names the one it calls itself.
    expect(mail?.tag).toEqual({ name: "Mail", module: 3, export: "Mail" });
    expect(fancy?.tag).toEqual({ name: "Fancy", module: 1, export: "default" });
    expect(menu?.tag).toEqual({ name: "Menu", module: 2, export: "Menu" });
    expect(menu?.children[0]).toMatchObject({ tag: { name: "Menu.Item", module: 2, export: "Menu", member: "Item" } });
    expect(div?.tag).toBe("div");
    expect(local?.tag).toEqual({ name: "Local" });
  });

  it("finds a component by name when a hot update has replaced the one that was exported", () => {
    // A second copy of each, as a module that was loaded again leaves behind: the same name, not the same thing.
    const again = (name: string) => Object.defineProperty((): ReactNode => null, "name", { value: name });
    const page = capture([node("a")], modules, host({ a: createElement(again("Stack"), { icon: again("Mail"), onClick: function send() {}, as: function Unknown() {} }) }));
    expect(only(page.nodes).tag).toEqual({ name: "Stack", module: 1, export: "Stack" });
    expect(prop(only(page.nodes), "icon")).toEqual({ kind: "component", ref: { name: "Mail", module: 3, export: "Mail" } });
    // A function no module exports under its name is a handler.
    expect(prop(only(page.nodes), "onClick")).toEqual({ kind: "function" });
    expect(prop(only(page.nodes), "as")).toEqual({ kind: "function" });
  });

  it("reads each kind of value a prop can have", () => {
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    const values = {
      onClick: () => {},
      onClose: noop,
      as: Fancy,
      icon: createElement(Mail),
      tabs: [createElement(Button, { key: "a" }), "plain"],
      style: { width: 240, gone: undefined, inner: { on: true } },
      when: new Date("2026-01-01T00:00:00.000Z"),
      pattern: /a+/g,
      big: 10n,
      map: new Map(),
      loop,
    };
    const element = only(capture([node("a")], modules, host({ a: createElement(Button, values) })).nodes);
    expect(prop(element, "onClick")).toEqual({ kind: "function" });
    // An exported helper is still a handler. An exported component is itself.
    expect(prop(element, "onClose")).toEqual({ kind: "function" });
    expect(prop(element, "as")).toEqual({ kind: "component", ref: { name: "Fancy", module: 1, export: "default" } });
    expect(prop(element, "icon")).toMatchObject({ kind: "nodes", nodes: [{ tag: { name: "Mail" } }] });
    expect(prop(element, "tabs")).toMatchObject({ kind: "list", items: [{ kind: "nodes", nodes: [{ key: "a" }] }, { kind: "literal", value: "plain" }] });
    expect(prop(element, "style")).toEqual({ kind: "object", entries: [["width", { kind: "literal", value: 240 }], ["inner", { kind: "object", entries: [["on", { kind: "literal", value: true }]] }]] });
    expect(prop(element, "when")).toEqual({ kind: "code", code: 'new Date("2026-01-01T00:00:00.000Z")' });
    expect(prop(element, "pattern")).toEqual({ kind: "code", code: "/a+/g" });
    expect(prop(element, "big")).toEqual({ kind: "code", code: "10n" });
    expect(prop(element, "map")).toEqual({ kind: "other", what: "a Map of its own kind" });
    expect(JSON.stringify(prop(element, "loop"))).toContain("a value that goes too deep");
  });

  it("keeps children that are not something to draw as a prop", () => {
    const element = only(capture([node("a")], modules, host({ a: createElement(Button, null, (() => null) as unknown as ReactNode) })).nodes);
    expect(element.children).toEqual([]);
    expect(prop(element, "children")).toEqual({ kind: "function" });
  });

  it("says what could not be drawn, and ends on a component that holds itself", () => {
    const page = capture([node("a"), node("gone")], modules, host({ a: createElement(Stack, null, held("a"), held("lost")) }));
    expect(page.problems).toEqual(["Left out: lost could not be drawn.", "Left out: gone could not be drawn."]);
    expect(only(page.nodes).children).toEqual([]);
  });

  it("survives a module whose exports cannot be read yet", () => {
    const broken = Object.defineProperty({}, "Button", { enumerable: true, get: () => { throw new ReferenceError("Cannot access 'Button' before initialization"); } }) as Record<string, unknown>;
    expect(only(capture([node("a")], [broken, ...modules], host({ a: createElement(Button) })).nodes).tag).toEqual({ name: "Button", module: 3, export: "Button" });
  });
});

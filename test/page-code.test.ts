import { describe, expect, it } from "vitest";
import { componentName, pageCode, type ComponentRef, type PageNode, type PageSource, type PageValue } from "../src/shared/page-code.ts";

const sources: PageSource[] = [{ from: "@/ui/Stack" }, { from: "@/ui/Button" }, { from: "lucide-react" }, { from: "../ui/Menu", relative: true }, { from: "@/ui/Other" }];
const Stack: ComponentRef = { name: "Stack", module: 0, export: "Stack" };
const Button: ComponentRef = { name: "Button", module: 1, export: "Button" };
const Mail: ComponentRef = { name: "Mail", module: 2, export: "Mail" };
const text = (words: string): PageNode => ({ kind: "text", text: words });
const lit = (value: string | number | boolean | null): PageValue => ({ kind: "literal", value });
const el = (tag: string | ComponentRef, props: [string, PageValue][] = [], children: PageNode[] = []): PageNode => ({ kind: "element", tag, props, children });
const code = (nodes: PageNode[], title = "Inbox") => pageCode({ title, nodes, sources }).code;
/** The function's body, without the header and imports. */
const body = (nodes: PageNode[]) => code(nodes).split("export function Inbox() {\n")[1]?.replace(/}\n$/, "");

describe("componentName", () => {
  it("makes a name code can use from any words", () => {
    expect(componentName("Inbox")).toBe("Inbox");
    expect(componentName("quote list, new")).toBe("QuoteListNew");
    expect(componentName("iPhone 17")).toBe("IPhone17");
    expect(componentName("2 up")).toBe("Page2Up");
    expect(componentName("  ")).toBe("Page");
    expect(componentName("---", "Component")).toBe("Component");
  });
});

describe("pageCode", () => {
  it("writes a page as one component, with an import for each thing it uses", () => {
    const file = pageCode({ title: "Inbox", nodes: [el(Stack, [["gap", lit("small")]], [el(Button, [], [text("Send")]), el(Button, [["kind", lit("quiet")]], [text("Cancel")])])], sources });
    expect(file.name).toBe("Inbox");
    expect(file.code).toBe(
      [
        "// Inbox, a page built in Matter.",
        "// Handlers are empty, and every value is fixed at what the board showed.",
        "// Not in this file: links between frames, the theme, and the frame's size.",
        "",
        'import { Button } from "@/ui/Button";',
        'import { Stack } from "@/ui/Stack";',
        "",
        "export function Inbox() {",
        "  return (",
        '    <Stack gap="small">',
        "      <Button>Send</Button>",
        '      <Button kind="quiet">Cancel</Button>',
        "    </Stack>",
        "  );",
        "}",
        "",
      ].join("\n"),
    );
  });

  it("wraps several things at the top in a fragment, and returns nothing for an empty page", () => {
    expect(body([el(Button), el(Button)])).toBe("  return (\n    <>\n      <Button />\n      <Button />\n    </>\n  );\n");
    expect(body([el(Button)])).toBe("  return <Button />;\n");
    expect(body([])).toBe("  return null;\n");
    expect(code([])).not.toContain("import");
  });

  it("writes each kind of prop the way it is typed", () => {
    const props: [string, PageValue][] = [
      ["label", lit("Send")],
      ["disabled", lit(true)],
      ["loading", lit(false)],
      ["count", lit(3)],
      ["icon", lit(null)],
      ["gone", { kind: "literal", value: undefined }],
      ["onClick", { kind: "function" }],
      ["as", { kind: "component", ref: Mail }],
      ["when", { kind: "code", code: 'new Date("2026-01-01T00:00:00.000Z")' }],
      ["aria-label", lit("Send it")],
    ];
    expect(body([el(Button, props)])).toBe(
      ["  return (", "    <Button", '      label="Send"', "      disabled", "      loading={false}", "      count={3}", "      icon={null}", "      onClick={() => {}}", "      as={Mail}", '      when={new Date("2026-01-01T00:00:00.000Z")}', '      aria-label="Send it"', "    />", "  );", ""].join("\n"),
    );
    expect(code([el(Button, props)])).toContain('import { Mail } from "lucide-react";');
  });

  it("writes a string JSX would read differently as a string in braces", () => {
    expect(body([el(Button, [["label", lit('Say "hi" & go')]])])).toBe('  return <Button label={"Say \\"hi\\" & go"} />;\n');
    expect(body([el(Button, [["label", lit("two\nlines")]])])).toBe('  return <Button label={"two\\nlines"} />;\n');
    expect(body([el(Button, [], [text("a < b")])])).toBe('  return <Button>{"a < b"}</Button>;\n');
    expect(body([el(Button, [], [text(" padded ")])])).toBe('  return <Button>{" padded "}</Button>;\n');
    expect(body([el(Button, [], [text("Tom & Jerry")])])).toBe('  return <Button>{"Tom & Jerry"}</Button>;\n');
    expect(body([el(Button, [], [text("It's 5 o'clock, \"now\".")])])).toBe("  return <Button>It's 5 o'clock, \"now\".</Button>;\n");
  });

  it("writes components handed over as props, alone or several", () => {
    const one: PageValue = { kind: "nodes", nodes: [el(Button, [], [text("New")])] };
    const two: PageValue = { kind: "nodes", nodes: [el(Button, [], [text("New")]), el(Mail)] };
    expect(body([el(Stack, [["action", one]])])).toBe("  return <Stack action={<Button>New</Button>} />;\n");
    expect(body([el(Stack, [["actions", two]])])).toBe(["  return (", "    <Stack", "      actions={", "        <>", "          <Button>New</Button>", "          <Mail />", "        </>", "      }", "    />", "  );", ""].join("\n"));
    expect(body([el(Stack, [["title", { kind: "nodes", nodes: [text("Words")] }]])])).toBe('  return <Stack title={"Words"} />;\n');
    expect(body([el(Stack, [["title", { kind: "nodes", nodes: [] }]])])).toBe("  return <Stack title={null} />;\n");
  });

  it("writes lists and objects on one line when they fit, and one entry a line when they do not", () => {
    const short: PageValue = { kind: "object", entries: [["width", lit(240)], ["data-x", lit("y")]] };
    expect(body([el("div", [["style", short]])])).toBe('  return <div style={{ width: 240, "data-x": "y" }} />;\n');
    expect(body([el(Stack, [["options", { kind: "list", items: [lit("a"), lit("b")] }]])])).toBe('  return <Stack options={["a", "b"]} />;\n');
    const long: PageValue = { kind: "list", items: ["Inbox", "Leads", "Customers", "Calls", "Reviews", "Reports", "Settings"].map((label) => ({ kind: "object", entries: [["label", lit(label)], ["count", lit(12)]] })) };
    const written = body([el(Stack, [["items", long]])]) as string;
    expect(written).toContain("      items={[\n        { label: \"Inbox\", count: 12 },\n");
    expect(written).toContain("        { label: \"Settings\", count: 12 },\n      ]}\n");
    expect(body([el(Stack, [["items", { kind: "list", items: [] }], ["style", { kind: "object", entries: [] }]])])).toBe("  return <Stack items={[]} style={{}} />;\n");
  });

  it("keeps the key of a component in a list", () => {
    const list: PageValue = { kind: "list", items: [{ kind: "nodes", nodes: [{ kind: "element", tag: Button, key: "a", props: [], children: [] }] }] };
    expect(body([el(Stack, [["tabs", list]])])).toBe('  return <Stack tabs={[<Button key="a" />]} />;\n');
  });

  it("breaks a tag that is too long, and keeps short words on the tag's own line", () => {
    const words = "A sentence that is long enough that the tag and the words cannot share one line of the file at all.";
    expect(body([el(Button, [["kind", lit("quiet")]], [text(words)])])).toBe(`  return (\n    <Button kind="quiet">\n      ${words}\n    </Button>\n  );\n`);
  });

  it("imports a default export, a member of an export, and two exports of one name", () => {
    const main: ComponentRef = { name: "Other", module: 4, export: "default" };
    const item: ComponentRef = { name: "Menu.Item", module: 3, export: "Menu", member: "Item" };
    const clash: ComponentRef = { name: "Button", module: 4, export: "Button" };
    const file = pageCode({ title: "Inbox", nodes: [el(main), el(item), el(Button), el(clash), el(clash)], sources, folder: "src/pages" }).code;
    expect(file).toContain('import { Menu } from "../ui/Menu";');
    expect(file).toContain('import { Button } from "@/ui/Button";');
    expect(file).toContain('import Other, { Button as Button2 } from "@/ui/Other";');
    expect(file).toContain("<Menu.Item />");
    expect(file).toContain("<Button2 />");
    expect(file).toContain("// Imports are written for a file in src/pages.");
  });

  it("says where relative imports are written from only when there are some", () => {
    const item: ComponentRef = { name: "Menu", module: 3, export: "Menu" };
    expect(pageCode({ title: "Inbox", nodes: [el(item)], sources }).code).toContain("// Imports are written for a file in the project's own folder.");
    expect(code([el(Button)])).not.toContain("Imports are written");
  });

  it("gives a component exported under a small name one a tag can have", () => {
    const small: ComponentRef = { name: "row", module: 4, export: "row" };
    const file = code([el(small)]);
    expect(file).toContain('import { row as Row } from "@/ui/Other";');
    expect(file).toContain("return <Row />;");
  });

  it("never gives an import the page's own name", () => {
    const file = pageCode({ title: "Button", nodes: [el(Button)], sources }).code;
    expect(file).toContain('import { Button as Button2 } from "@/ui/Button";');
    expect(file).toContain("export function Button() {\n  return <Button2 />;");
  });

  it("names in the header what it could not import or write", () => {
    const file = pageCode({
      title: "Inbox",
      nodes: [el({ name: "OneProperty" }), el({ name: "" }), el(Button, [["options", { kind: "other", what: "a Map of its own kind" }], ["bad name", lit(1)]])],
      sources,
      problems: ['Left out: no component has the id "gone".'],
    }).code;
    expect(file).toContain("// Not imported, because no module of the project exports them: OneProperty and Component.");
    expect(file).toContain('// Left out, because code cannot say them: options of Button (a Map of its own kind) and "bad name" of Button (not a name a prop can have in JSX).');
    expect(file).toContain('// Left out: no component has the id "gone".');
    expect(file).toContain("<OneProperty />");
    expect(file).toContain("<Button options={undefined} />");
  });

  it("has no em dash and nothing of Matter's in what it writes", () => {
    const file = code([el(Stack, [], [el(Button, [["onClick", { kind: "function" }]], [text("Send")])])]);
    expect(file).not.toMatch(/\u2014|data-matter|className/);
  });
});

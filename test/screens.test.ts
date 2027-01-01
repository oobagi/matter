import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { entrySource, screenFiles, screenFolderOf, usualComponents, type ScreenFolder } from "../src/server/config.ts";
import { describe as describeDefinition } from "../src/shared/definitions.ts";
import { isScreenFile, screenDefinitions, screenName } from "../src/shared/screens.ts";

const draw = (component: unknown) => ({ drew: component }) as never;

describe("a file of screens", () => {
  it("is a file of components, and not a test or a story", () => {
    expect(isScreenFile("Inbox.tsx")).toBe(true);
    expect(isScreenFile("inbox.jsx")).toBe(true);
    expect(isScreenFile("Inbox.test.tsx")).toBe(false);
    expect(isScreenFile("Inbox.stories.tsx")).toBe(false);
    expect(isScreenFile("inbox.ts")).toBe(false);
    expect(isScreenFile("notes.md")).toBe(false);
  });

  it("names what it exports by default after itself, or after its folder", () => {
    expect(screenName("matter/drafts/QuoteReply.tsx")).toBe("Quote reply");
    expect(screenName("src/screens/job-list.tsx")).toBe("Job list");
    expect(screenName("app/settings/page.tsx")).toBe("Settings");
    expect(screenName("src/screens/inbox/index.tsx")).toBe("Inbox");
  });
});

describe("the screens of a file", () => {
  function Inbox() {
    return null;
  }
  function InboxEmpty() {
    return null;
  }
  const Memoed = { $$typeof: Symbol.for("react.memo"), type: Inbox };

  it("are the components it exports, the default first and named for the file", () => {
    const found = screenDefinitions([{ path: "matter/drafts/Inbox.tsx", kind: "draft", module: { InboxEmpty, default: Inbox, Memoed } }], draw);
    expect(found.map(({ id, name, group, screen, file }) => ({ id, name, group, screen, file }))).toEqual([
      { id: "matter/drafts/Inbox.tsx", name: "Inbox", group: "Drafts", screen: "draft", file: "matter/drafts/Inbox.tsx" },
      { id: "matter/drafts/Inbox.tsx#InboxEmpty", name: "Inbox empty", group: "Drafts", screen: "draft", file: "matter/drafts/Inbox.tsx" },
      { id: "matter/drafts/Inbox.tsx#Memoed", name: "Memoed", group: "Drafts", screen: "draft", file: "matter/drafts/Inbox.tsx" },
    ]);
    expect(found[0]?.render?.({}, () => {}, {}, "board")).toEqual({ drew: Inbox });
    expect(found[0]).toMatchObject({ width: 1280, height: 800 });
  });

  it("leave out what is not a component, and a component exported twice", () => {
    const found = screenDefinitions([{ path: "src/screens/Jobs.tsx", kind: "app", module: { default: Inbox, Inbox, useJobs: () => [], loader: () => null, SORTS: ["a"], meta: { title: "Jobs" } } }], draw);
    expect(found.map((definition) => definition.id)).toEqual(["src/screens/Jobs.tsx"]);
    expect(found[0]?.group).toBe("Screens");
  });

  it("is one screen that says why, for a file that could not be loaded", () => {
    const [broken] = screenDefinitions([{ path: "matter/drafts/Broken.tsx", kind: "draft", error: "Unexpected token" }], draw);
    expect(broken).toMatchObject({ id: "matter/drafts/Broken.tsx", name: "Broken", about: "Unexpected token" });
    expect(() => broken?.render?.({}, () => {}, {}, "board")).toThrow("Unexpected token");
    // One that has not loaded yet is not there at all.
    expect(screenDefinitions([{ path: "matter/drafts/Late.tsx", kind: "draft" }], draw)).toEqual([]);
  });

  it("say so in what the app is told of them", () => {
    const [definition] = screenDefinitions([{ path: "src/screens/Jobs.tsx", kind: "app", module: { default: Inbox } }], draw);
    expect(describeDefinition(definition as NonNullable<typeof definition>)).toMatchObject({ id: "src/screens/Jobs.tsx", screen: "app", file: "src/screens/Jobs.tsx", live: true, width: 1280, height: 800 });
  });
});

describe("the components of a folder", () => {
  function Button() {
    return null;
  }
  function TopBar() {
    return null;
  }

  it("are each a definition with the controls read from the file, drawn with what the controls say", () => {
    const found = screenDefinitions(
      [{ path: "src/ui/Button.tsx", kind: "component", group: "Forms", found: [{ exported: "Button", name: "Button", controls: { label: { type: "text", value: "Send" }, hint: { type: "text", value: "" } } }], module: { Button, default: TopBar, useButton: () => 1 } }],
      (component, props) => ({ drew: component, props }) as never,
    );
    expect(found.map(({ id, name, group, file, screen }) => ({ id, name, group, file, screen }))).toEqual([
      { id: "src/ui/Button.tsx#Button", name: "Button", group: "Forms", file: "src/ui/Button.tsx", screen: undefined },
      // One the file was not read for is still listed, by the file's name, with nothing to set.
      { id: "src/ui/Button.tsx", name: "Button", group: "Forms", file: "src/ui/Button.tsx", screen: undefined },
    ]);
    // Words that are empty are left out, as if nobody wrote them.
    expect(found[0]?.render?.({ label: "Send", hint: "" } as never, () => {}, {}, "board")).toEqual({ drew: Button, props: { label: "Send" } });
    expect(found[0]?.width).toBeUndefined();
  });

  it("are none for a file that did not load", () => {
    expect(screenDefinitions([{ path: "src/ui/Broken.tsx", kind: "component", error: "no" }], draw)).toEqual([]);
  });
});

describe("the files of a project's screens", () => {
  const root = mkdtempSync(path.join(tmpdir(), "matter-screens-"));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  const write = (name: string) => {
    const file = path.join(root, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, "export default function A() { return null; }\n");
    return file;
  };
  const folders: ScreenFolder[] = [
    { dir: path.join(root, "matter/drafts"), kind: "draft" },
    { dir: path.join(root, "src/screens"), kind: "app" },
    { dir: path.join(root, "nowhere"), kind: "app" },
  ];
  write("src/screens/Jobs.tsx");
  write("src/screens/settings/Billing.tsx");
  write("src/screens/Jobs.test.tsx");
  write("src/screens/node_modules/x/Y.tsx");
  write("src/screens/helpers.ts");
  write("matter/drafts/Inbox.tsx");
  write("matter/boards/Inbox.tsx");

  it("are found in the folders, the app's first, and a folder that is not there has none", () => {
    expect(screenFiles(folders, root).map(({ path: from, kind, address }) => ({ path: from, kind, address }))).toEqual([
      { path: "src/screens/Jobs.tsx", kind: "app", address: "/src/screens/Jobs.tsx" },
      { path: "src/screens/settings/Billing.tsx", kind: "app", address: "/src/screens/settings/Billing.tsx" },
      { path: "matter/drafts/Inbox.tsx", kind: "draft", address: "/matter/drafts/Inbox.tsx" },
    ]);
  });

  it("are the files of components too, last, each under the folder it is in", () => {
    write("src/ui/Button.tsx");
    write("src/ui/forms/Field.tsx");
    const files = screenFiles([...folders, { dir: path.join(root, "src/ui"), kind: "component" }], root).filter((file) => file.kind === "component");
    expect(files.map(({ path: from, group }) => ({ path: from, group }))).toEqual([
      { path: "src/ui/Button.tsx", group: "Components" },
      { path: "src/ui/forms/Field.tsx", group: "Forms" },
    ]);
    expect(usualComponents(root)).toEqual([{ dir: path.join(root, "src/ui"), kind: "component" }]);
  });

  it("are told from every other file", () => {
    expect(screenFolderOf(folders, path.join(root, "matter/drafts/New.tsx"))?.kind).toBe("draft");
    expect(screenFolderOf(folders, path.join(root, "src/screens/deep/New.jsx"))?.kind).toBe("app");
    expect(screenFolderOf(folders, path.join(root, "matter/boards/main.json"))).toBeUndefined();
    expect(screenFolderOf(folders, path.join(root, "src/ui/Button.tsx"))).toBeUndefined();
    expect(screenFolderOf(folders, path.join(root, "src/screens/notes.md"))).toBeUndefined();
  });

  it("are loaded one by one by the module that loads the project, which takes their changes", () => {
    const config = { dir: path.join(root, "matter"), setup: [], themes: [], tokens: [], screens: folders };
    const source = entrySource(config, "/@matter/runtime.js", screenFiles(folders, root));
    expect(source).toContain(`const screens = [{"path":"src/screens/Jobs.tsx","kind":"app"},{"path":"src/screens/settings/Billing.tsx","kind":"app"},{"path":"matter/drafts/Inbox.tsx","kind":"draft"}];`);
    expect(source).toContain(`import("/matter/drafts/Inbox.tsx").then((module) => { screens[2].module = module; }`);
    expect(source).toContain(`import.meta.hot.accept("/matter/drafts/Inbox.tsx", (next) => {`);
    expect(source).toContain(`load(definitions, { wrapper: wrapper.default, screens })`);
    // With a definitions file as well, both are loaded.
    expect(entrySource({ ...config, components: "/src/components.tsx" }, "/@matter/runtime.js", screenFiles(folders, root))).toContain(`definitions = await import("/src/components.tsx");`);
  });
});

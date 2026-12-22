# Showing your components

Matter can put your project's own components on a board, live. You tell it where they are with a small config file, and you describe each one with a plain object called a definition.

Nothing gets installed in your project and none of your code has to change.

## What you need

A project that Vite can serve (Vite 6 or newer) with React. Matter starts your project's own Vite, with your `vite.config`, so your CSS, fonts, Tailwind, path aliases and plugins all apply.

## The config

Put `matter.config.ts` in the folder you start Matter on, next to `vite.config.ts`. A `.mts`, `.js`, `.mjs` or `.json` file works too.

```ts
export default {
  components: "./src/components.tsx",
  setup: ["./src/index.css"],
};
```

| Field | |
|---|---|
| `components` | The file that exports your definitions. |
| `export` | Which export of that file to read. Leave it out and Matter uses the default export, or else every export that is a list of definitions. |
| `setup` | Modules to load first, for their effect: your global stylesheet, a font package, anything your app's entry file imports that your components count on. |
| `wrapper` | A file whose default export is a component that wraps every instance. Use it for providers (theme, router, query client). It receives `children`. |
| `dir` | Where boards and pictures are kept. Default `matter`. |

Paths are relative to the config file. Package names work in `setup`.

Every field is optional. With no config at all, Matter still opens and everything but the Components panel works.

Save the config while Matter is running and the page reloads with the change.

## A definition

```tsx
import { Button } from "./ui/Button";

export default [
  {
    name: "Button",
    group: "Controls",
    about: "The main action on a surface is primary. Everything else is secondary.",
    controls: {
      kind: { type: "select", options: ["primary", "secondary"], value: "primary" },
      label: { type: "text", value: "Send quote" },
      disabled: { type: "toggle", value: false },
    },
    render: ({ kind, label, disabled }) => (
      <Button kind={kind} disabled={disabled}>
        {label}
      </Button>
    ),
    states: [
      { label: "Disabled", node: <Button disabled>Label</Button> },
      { label: "Hover", node: <Button>Label</Button>, show: "hover" },
    ],
    props: { kind: "primary | secondary", disabled: "boolean" },
  },
];
```

| Field | |
|---|---|
| `name` | What it is called in the panel. Required. |
| `id` | What board files call it. Leave it out and it is the name in lowercase with dashes. |
| `group` | The heading it is listed under. |
| `about` | A sentence or two, shown when an instance is selected. |
| `controls` | The things to play with. See below. |
| `render(values, set)` | The live component. `values` holds each control's current value. |
| `states` | Fixed looks worth keeping, each with a `label` and a `node`. |
| `props` | Prop names and their types in a few words, shown for reference. |
| `width` | How wide the live component starts, in pixels. Leave it out and it takes the width it wants. Over 200, its tile in the panel gets a full row. |

A definition needs a `name` and at least a `render` or one state.

### Controls

| | |
|---|---|
| `{ type: "select", options: [...], value }` | One of a few choices. |
| `{ type: "text", value }` | A line of text. |
| `{ type: "toggle", value }` | On or off. |
| `{ type: "number", value, min?, max?, step? }` | A number. |

`value` is where the control starts. A board file only stores the values someone changed.

### Letting the component change itself

`render` gets a second argument, `set`. Call it to write a control back, so that clicking the component on the board does what it does in your app:

```tsx
render: ({ checked }, set) => <Switch checked={checked} onChange={(next) => set({ checked: next })} />,
```

### States

A state is a ready-made look: "Disabled", "With an icon", "Empty". Pick one in the properties panel and the instance shows that node as it is, with no controls.

| Field | |
|---|---|
| `label` | Its name. Board files refer to a state by this. |
| `node` | What to draw. |
| `show` | `hover`, `active` or `focus`: hold on a look that only a pointer or the keyboard gives. See below. |
| `width` | How wide it starts, in pixels. |
| `wide` | Shorthand: `true` is 720, `"half"` is 384. |

For `show`, Matter wraps the state in an element with the class `show-hover`, `show-active` or `show-focus`, and it is up to your CSS to honor it:

```css
.button:hover,
.show-hover .button {
  background: var(--button-hover);
}
```

## Types, if you want them

The objects above are all Matter needs. If you would like your editor to check them and Matter is installed in your project, it exports helpers:

```ts
import { component, defineConfig, select, text, toggle } from "matter-canvas";

export default defineConfig({ components: "./src/components.tsx" });

component({
  name: "Button",
  controls: { kind: select(["primary", "secondary"]), label: text("Send"), disabled: toggle() },
  render: ({ kind, label, disabled }) => <Button kind={kind} disabled={disabled}>{label}</Button>,
});
```

## A project that already has a gallery

If your app already keeps a list of component examples for a gallery page, point `components` at it. Matter reads any export that is a list of objects with a `name` and a `render` or `states`, and ignores fields it does not know. You may not need to write anything new.

## How components are drawn, and what that means

Matter's own interface lives in a shadow root, so your CSS cannot reach it and its CSS cannot reach your components. Your components are drawn by your own copy of React into ordinary elements on the same page, and shown through the canvas. That keeps them fast and exactly as styled, with these limits:

- **A frame is not a real screen.** A component inside a phone frame still sees the browser window's width, so `@media` queries answer for the window. Container queries work as usual.
- **Menus and dialogs** that your components open in a portal appear in the right place but are not scaled by the board's zoom.
- **It is not a sandbox.** Your components run in the page, as they do in your app.
- **On the board a component is an object until you use it.** In Edit, a press anywhere on it selects it and a drag moves it; nothing inside it reacts, and Tab passes it by. Switch to Interact (`P`) to use every component as you would in your app, or double click one to use just that one. `Escape` goes back.
- **Words in a component cannot be selected** on the board, so a drag never leaves text highlighted. Text boxes work as usual.

## When something is off

- **The panel says no components.** Check the path in `components`, and that the file exports a list. The terminal prints the file Matter is reading when it starts.
- **A component has no styles.** Add your global stylesheet to `setup`.
- **A component throws.** The instance shows the error in its place. The rest of the board keeps working.
- **A provider is missing.** Add a `wrapper`.

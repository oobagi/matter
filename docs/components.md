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
| `wrapper` | A file whose default export is a component that wraps every instance. Use it for providers (router, query client). See [The wrapper](#the-wrapper). |
| `themes` | Your themes, such as light and dark, each with the class that turns it on. See [Themes](#themes). |
| `tokens` | The stylesheet that holds your design tokens, or a list of them. See [Tokens](#tokens). |
| `dir` | Where boards and pictures are kept. Default `matter`. |
| `layout` | The component your app lays screens out with, by name. Matter then builds screens with it. See [Naming your layout component](#naming-your-layout-component). |
| `pages` | The folder your app keeps its pages in. An [exported page](#a-page-as-code) is written to be put there. Matter never writes into it. |

Paths are relative to the config file. Package names work in `setup`.

Every field is optional. With no config at all, Matter still opens and everything but the Components tab works.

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
| `about` | A sentence or two, shown in the component's [details](#component-details). |
| `background` | What its tile and its examples are painted with, edge to edge: any CSS `background`, such as `"var(--color-sheet)"`. See [The color behind a preview](#the-color-behind-a-preview). |
| `controls` | The things to play with. See below. |
| `render(values, set, slots, where)` | The live component. `values` holds each control's current value. The rest is covered below. |
| `slots` | The places in the component that take other components, by name. See [Components that hold others](#components-that-hold-others). |
| `states` | Fixed looks worth keeping, each with a `label` and a `node`. |
| `props` | Prop names and a line about each, shown for reference. See below. |
| `width` | How wide the live component starts, in pixels. Naming one says the component is written to fill the width it is given, and Matter lays it out that way. Leave it out and the component keeps its own size. Over 200, its tile in the panel gets a full row. See [The box](#the-box-size-and-resizing). |
| `height` | How tall the live component starts, in pixels. Naming one says the component fills the height it is given too. Leave it out and it is as tall as it draws. |

Matter ignores fields it does not know, and hands them to your [wrapper](#the-wrapper).

A definition needs a `name` and at least a `render` or one state.

### Controls

| | |
|---|---|
| `{ type: "select", options: [...], value }` | One of a few choices. |
| `{ type: "text", value }` | A line of text. Drawn as it is, it can also be typed right on the board, where it is drawn. |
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
| `height` | How tall it starts, in pixels. |
| `wide` | Shorthand for a width: `true` is 720, `"half"` is 384. |

For `show`, Matter wraps the state in an element with the class `show-hover`, `show-active` or `show-focus`, and it is up to your CSS to honor it:

```css
.button:hover,
.show-hover .button {
  background: var(--button-hover);
}
```

### Props

`props` is for reading, and nothing checks it against the component. Each prop is its name and one line:

```ts
props: {
  kind: "primary | secondary | quiet = primary: which one it is",
  "icon?": "icon name: shown before the label",
  onChange: "(value) => void",
  items: "{ id, label, count? }[]",
  children: "the label",
},
```

| You write | It is shown as |
|---|---|
| `type` | The type, in a code font, with each part in its own color. |
| `type: what it is for` | The type, and the rest as plain text. |
| `type = value` | The type and its default. |
| Only what it is for | Plain text, with no type. |
| A `?` after the name | An optional prop. |

Matter takes as a type what is written like one: `string`, `boolean`, `function`, a name such as `ReactNode`, choices with `|` between them, a function with `=>`, an object in `{ }`, and any of these with `[]` after it. A word or two before a colon counts as the type as well, so `icon name: shown before the label` reads as it was meant. Words after a type and a comma, as in `number, or a list of them`, go with what the prop is for. Anything else is what the prop is for.

## Components that hold others

A window, a card or a stack is a component other components go inside. A definition says so with `slots`, a list of names, and `render` gets what was put in each as its third argument:

```tsx
{
  name: "Card",
  controls: { title: { type: "text", value: "Maple removal" } },
  slots: ["children", "footer"],
  render: ({ title }, set, slots) => (
    <Card title={title} footer={slots.footer}>
      {slots.children ?? <Button kind="secondary">Follow up</Button>}
    </Card>
  ),
}
```

On a board, a component dragged over this one goes into it: from the board, from the Components tab, or from a picture in its details. Inside, a drag changes the order, and a line shows where it would go. Hold Command or Control while you let go to leave it on the board on top.

- **`slots.<name>`** is what was put in that slot, in order, ready to hand to the component as a prop or as its children. A slot nothing is in is `undefined`, so `??` can show something else there.
- **The first name is the usual one.** A component dropped on this one goes into it. With two or more slots, the properties panel has a Slot menu for the selected child.
- **A named state holds nothing.** A state is a fixed look, so only the live component takes others.
- **The fourth argument, `where`,** is `"board"`, `"details"` or `"tile"`, the same as the [wrapper](#the-wrapper) gets. Use it to show a sample in the tile and the details and nothing on a board:

```tsx
render: (values, set, slots, where) => (
  <Stack {...values}>{slots.children ?? (where === "board" ? null : <Sample />)}</Stack>
),
```

**An empty one keeps a little room on a board.** A stack with nothing in it would draw as nothing, with nowhere to drop the first thing. So while a component's first slot is empty, the element it draws is kept at least 48 pixels each way, with a faint dashed line around it. For that it has to draw an element with nothing in it, as the stack above does. This is only on a board, and is never part of an export.

### Pages

A screen can be a **page**. A page holds components the way your app's root element does, one after the other from the top, and nothing in it has a position. With a [layout component named](#naming-your-layout-component), every screen the Screen button makes is a page, and a screen from an older board becomes one with **Layout: Add** in its panel, which takes in the components already lying wholly inside it, in reading order. In a board file it is `"page": true` on the frame.

A page is made only of your components. Notes, connectors and pictures can still lie over it, as over any screen, but they are not part of it. So everything about a page can be written with your own components and their props, and nothing in it is a size or a gap that only Matter knows.

### Layout comes from your components

Matter has no layout settings of its own. A page is laid out by a component of yours that takes children: a `Stack`, a `Row`, a `Grid`, whatever your app builds screens from. Its direction, gap, padding and alignment are its controls, so the choices on a board are the ones your code has. If your app has no such component yet, it is a small one to add, and the [sample app](../examples/sample-app/src/ui/Stack.tsx) has one to copy.

For Matter to show where a dragged component would go, a layout component needs to do three things:

1. **List `slots`,** and put `slots.children` straight inside the element that lays them out.
2. **Lay its children out with flex, grid or plain block flow.** Matter reads the direction from the browser, so there is nothing to declare. Space them however your app does: Matter puts no element of its own around a held component, so the markup on a board is the markup in your app, and rules that pick children out (`> * + *`, `:first-child`, `:has(> button)`) match the same elements in both.
3. **Take its children as they are.** One that reads, counts or clones its children in React sees Matter's own components there on a board, each of which draws yours.

How a child sizes itself inside a stack is a prop too. In the sample app a `Stack` has `grow`, to take the room that is left, and `fill`, to be as large as what it is in. Words on a page are a component as well: a `Text` with your type styles as its variants.

**Draw the component and nothing around it.** What a held component draws is laid out by the component that holds it, exactly as in your app. A `<div className="w-full">` around the component in `render` becomes the thing that is laid out, and the component inside it no longer follows the stack. Put providers and surfaces in the [wrapper](#the-wrapper).

### Naming your layout component

Tell Matter which component that is, and it can do the work of laying out for you:

```ts
export default {
  components: "./src/components.tsx",
  layout: "Stack",
};
```

The name is a definition's `name` or its id. The definition has to be live and list `slots`. Then:

- The Screen button (`F`) makes a **screen**: a page with one of these in it, filling it. That one is the screen's own layout. It is never picked by itself and has no row in the Layers list: its direction, gap and padding are in the screen's panel, and what is dropped on the screen lands in it.
- The Components tab starts with a **Row** and a **Column** tile: this component, set to run across or down. They are there when it has a direction control.
- A selected one has a **Layout** section first in its properties, with a control for each thing below, and a **Size** section under it. Something held by one gets a **Width** or a **Height** row in Size, and an edge to drag on the board. See [Sizes set by hand](#sizes-set-by-hand).
- `Shift A` wraps the selection in one, and `Alt Shift A` or the Unwrap button beside Layout unwraps it.
- The Layers list names each one **Row** or **Column**, by the way it runs.

Matter finds the controls by their names, and only by an exact name, so it never sets the wrong prop:

| | Control names it knows | Values it knows |
|---|---|---|
| Direction | `direction`, `dir`, `orientation`, `axis`, `flow`, or a toggle named `row`, `horizontal`, `inline`, `column` or `vertical` | `row`, `horizontal`, `x`, `across`, `inline` and `column`, `col`, `vertical`, `y`, `down`, `block` |
| Gap | `gap`, `spacing`, `space` | whatever the control allows |
| Padding | `padding`, `pad`, `inset` | whatever the control allows |
| Align (across the direction) | `align`, `alignItems`, `items`, `cross` | `start`, `center`, `end`, `stretch`, and the usual other words for them (`top`, `middle`, `flex-end`, `fill`) |
| Justify (along it) | `justify`, `justifyContent`, `distribute`, `main` | `start`, `center`, `end`, `between` (`space-between`, `apart`) |
| Take the room left | a toggle named `grow`, `flex` or `expand` | |
| Fill what it is in | a toggle named `fill`, `full` or `fullSize` | |
| Width | a select or a number named `width` or `w` | `auto`, `hug`, `fit` or `none` for no width of its own, `fill` or `full` for all the room, and every other value is a width |
| Height | a select or a number named `height` or `h` | the same |

Where your names differ, say so. Anything you leave out is still found by name:

```ts
layout: {
  component: "Box",
  direction: { control: "flow", row: "across", column: "down" },
  gap: "room",
  align: { control: "cross", start: "near", center: "mid", end: "far", stretch: "wide" },
  justify: { control: "main", start: "near", center: "mid", end: "far", between: "apart" },
  grow: "rest",
  fill: "whole",
  width: "span",
  height: { control: "tall", hug: "natural", fill: "screen" },
},
```

What can be chosen is always what the control allows. A gap that is a select of `none`, `small`, `medium` and `large` offers those four and nothing else, and a number control is a number field. A control Matter finds nothing for has no row, and a place your component has no value for has no dot in the grid. A value Matter has no word for (a `baseline`, a `row-reverse`) is still there to choose: its control stays under Style.

Any component can say how much room it takes in a stack. Give it a toggle with the same name as the layout component's, or one of the names above, and it gets the Width or Height row too.

### Sizes set by hand

Between two things in a stack there is an edge to drag. It sizes one of the two, and what it writes is that component's own width or height control, so a size on a board is always one your code has:

- **A select of named sizes** (`auto | rail | list`): the edge stops only at the named ones, whichever is nearest the pointer. Matter draws the component with each to learn how large it comes out, so your CSS decides what `rail` is.
- **A number**: the edge moves in the control's `step`, counted from its `min`, and stays within `min` and `max`.

```tsx
controls: {
  width: { type: "select", options: ["auto", "rail", "list"], value: "auto" },
  height: { type: "number", value: 0, min: 112, max: 480, step: 8 },
}
```

The value that means "no size of its own" is Hug. For a select that is `auto`, `hug`, `fit` or `none`, or the value your config names as `hug`. For a number it is the value your config names, or `0` when that is where the control starts. A number that starts anywhere else has no Hug. A double click on the edge sets Hug.

The edge sizes the thing before it. When that one is set to Fill it takes the room that is left, so the edge sizes the thing after it instead. When neither has a size to set, the edge does not move, and inside a selected stack it says why.

Everything inside a stack has a **Width** and a **Height** row in its properties: the size it is drawn at, which you can type over, and Fixed, Hug or Fill. Named sizes of the component's own follow those. Where your component has a control that can say the choice, that control is set, and the page's code is only your props. Where it has none, Matter sets the size itself, as a style on what the component draws, and the board file keeps it under `sized`. The size controls count on the layout component and on any other component, by the same exact names.

The second example app, [`examples/plain-app`](../examples/plain-app), names everything its own way.

### A page as code

A page exports as a `.tsx` file. Select the page, and next to **Export** in the properties panel choose **Copy** or **Download**. Matter never writes the file into your project.

```tsx
// Quote list, a page built in Matter.
// Handlers are empty, and every value is fixed at what the board showed.
// Not in this file: links between frames, the theme, and the frame's size.

import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Stack } from "@/ui/Stack";

export function QuoteList() {
  return (
    <Stack padding="medium">
      <Card
        title="Maple removal"
        body="Quote sent Tuesday."
        footer={<Button kind="secondary">Follow up</Button>}
      >
        <Badge tone="good">Paid</Badge>
      </Card>
    </Stack>
  );
}
```

**The file is what `render` returned.** Each component on the page is written as the elements its definition's `render` returned for it on the board, with what it holds in the place `render` put `slots.<name>`. So the file has the same components, the same props, the same nesting and the same words, and nothing of Matter's. A component placed as a [named state](#states) is written as that state's `node`.

**Keep `render` to what you would type.** A prop passed at the value the component already starts from is written all the same, since Matter cannot know it is the default. Leave those out and the page reads as someone would have typed it:

```tsx
const unless = <T,>(value: T, start: T) => (value === start ? undefined : value);

render: ({ kind, label }) => <Button kind={unless(kind, "primary")}>{label}</Button>,
```

A prop that is `undefined` is not written. Anything else `render` puts around the component, such as a `<div>` or a sample helper, is in the file too.

**Imports come from your modules.** Matter follows what your definitions file imports, finds each component among the exports of those modules, and imports it from the nearest one that has it: a named export, a default export, or a member such as `Menu.Item`. A package is imported by its name. For a module of your own:

- an alias in your Vite config's `resolve.alias` that covers the file is used (`@/ui/Button`), since it holds wherever the page ends up;
- otherwise the import is a path from the config's `pages` folder (`../ui/Button`), or from the project's own folder when the config names none. The top of the file says which.

A component that no module exports, such as one written inside the definitions file and not exported, is written by name with no import, and the top of the file lists it.

**What a slot gets.** On a board `slots.<name>` is a list. In the file it is the components themselves: one alone, or several in a fragment when the slot is a prop. So treat a slot as something to draw. A component that maps over the prop gets a list on the board and a fragment in the page.

**What is not in it.** The top of the file says so each time:

- Handlers. A function prop is written `() => {}`, so a required one is still there to fill in. A component handed over as a prop, such as `icon={Mail}`, is kept.
- Changing values. A switch that was on is written `checked`. There is no state in the file.
- Links between frames, the theme, and the frame's size.

**A size Matter set.** A component sized by a prop of its own is written with that prop. One given a size it has no prop for is written inside a `div` with that size as its `style`, which the component fills. Give the component a prop for its size and the `div` is gone.
- A value code cannot say, such as a `Map`. It is written `undefined` and named at the top.

## The box: size and resizing

Every component on a board sits in a box. The box is what you move, and you can resize it from its edges and corners, like a frame. The component lives inside it.

**How the box starts**

On a board a component is only itself, so its box starts as the component's own size wherever it has one. Matter finds out by looking: the first time a component is put on a board it is given room, and Matter sees whether it takes it.

- **A component with a size of its own**, such as a button or a menu, gets a box that fits it exactly. The box you select is the component. A `width` or `height` on a state does not change that.
- **A component that fills its container** has no size of its own and would collapse, so it needs one to start at:
  - **Width.** The `width` of the state, or of the definition for the live component. Without one it starts 480 wide.
  - **Height.** The `height` of the state or the definition, when the component fills the height it is given too. Without one, the box is as tall as the component draws, and stays that way as the width changes.

So `width` and `height` are the room a component is offered. One that takes the room starts at that size, and one that does not keeps its own. Each side is decided on its own: a reply box can take the width it is offered and keep its own height.

A component written into a board file with no `w` or `h` starts the same way: Matter gives it these sizes once it has drawn, and writes them back. So a script or an agent can place a component by `x`, `y` and `component` alone. A `w` or `h` that is in the file is never changed.

[Component details](#component-details) and the tiles in the panel are different: there a component is shown at the `width` and `height` its definition names, with whatever your [wrapper](#the-wrapper) draws around it.

**A component inside a page or another component has no box.** It is as large as what holds it lays it out, so it has no grips and no `w` or `h`. Change its size the way your code would: with a prop of its own, or of the stack it is in.

**Resizing.** Dragging an edge or a corner sets the box's width, and its height once you drag the top, the bottom or a corner. Both are kept in the board file as `w` and `h`. Resizing reflows the component, the way a narrower window would. It never scales it.

**What the component does inside the box.** That is up to the component:

- One that fills its container follows the box.
- One with its own size keeps it, and sits in the middle of a larger box.

**To make a component fill**, name the side in its definition. A `width` says the live component is written to fill the width of whatever it is in, the way a header, a card or a row of a list fills its column. A `height` says the same of its height, for a pane or a thread. Matter then lays the component out across that side of the box, as the column would in your app. `render` returns the component alone, with nothing around it to make it fill, so what a page exports is your component and nothing else.

```tsx
{
  name: "Header",
  // A header takes the width of its column. In its tile, in its details and on a board, it takes the width of its box.
  width: 640,
  render: ({ title }) => <Header title={title} />,
}
```

Matter does this with two rules on the outermost element the component draws: `flex-grow: 1` for a width and `align-self: stretch` for a height. They sit in a cascade layer of Matter's own that comes first in the page, so anything your CSS says about the same element wins: a `max-width`, a `flex: none`. It goes for the live component only. A state is drawn exactly as its `node` is written, so wrap it there if it needs a container.

A component can also fill by how it is written. Matter's box is a flex row as large as the item, which centers what is in it, so an outermost element fills with:

- for the width: `width: 100%` or `flex: 1`. A `max-width` is fine: the component grows to it and is centered from there.
- for the height: `height: 100%` or `align-self: stretch`.

```tsx
// Follows the box in both directions.
<div style={{ width: "100%", height: "100%" }}>...</div>

// Follows the width up to 720, and keeps its own height.
<div style={{ width: "100%", maxWidth: 720 }}>...</div>
```

A component that only fills when its parent is a certain kind of container (a grid cell, a column with a set height) will not know it is in one here. Name the side in its definition, or give the outermost element the sizes above. Do not put a container around it in `render`: see [Components that hold others](#components-that-hold-others).

## Themes

If your project has more than one look, list them in the config:

```ts
export default {
  components: "./src/components.tsx",
  setup: ["./src/index.css"],
  themes: [
    { name: "Light", class: "" },
    { name: "Dark", class: "dark" },
  ],
};
```

| Field | |
|---|---|
| `name` | What the theme is called in Matter and in board files. |
| `class` | The class that turns it on. Empty for the look your page has with no class. Several classes, separated by spaces, work too. |

The first theme is the one a board starts in. The menu under the zoom percent lists the themes, and sets the theme of the whole board. With two themes, `Option M` goes from one to the other. A frame or a section can name its own theme in its properties, which also offers "Same as board", so light and dark can sit side by side. A frame's or a section's theme applies to everything wholly inside it. Both are kept in the board file.

Matter puts the theme's class on an element around each component, and gives a frame the page background of its theme. For that to work, your CSS has to answer to the class **on any element**, not only on `<html>`:

```css
:root {
  --color-page: #f6f4ee;
  --color-ink: #17233b;
  color-scheme: light;
}

/* Works on any element, so two themes can share a page. */
.dark {
  --color-page: #12161c;
  --color-ink: #eef1f5;
  color-scheme: dark;
}
```

- Tokens written under `html.dark` or `:root.dark` only change with the whole page, so a component in a dark frame would not see them.
- Styles under `@media (prefers-color-scheme: dark)` follow the computer, not the board. With Tailwind, make `dark:` follow the class: `@custom-variant dark (&:where(.dark, .dark *));`.
- Set `color-scheme` with the class, so scroll bars and form controls follow too.

**Text color.** Text inherits its color from `<body>`, and `<body>` is outside every themed element. So when your `<body>` or `<html>` sets `color` or `background` from a token (`color: var(--color-ink)`), Matter works the same declaration out again inside each theme: text in a dark frame starts from the dark ink, and the frame is filled with the dark page color.

**Menus, dialogs and toasts.** Anything a component adds straight to `<body>` (a portal) is outside the element that carries the class. So Matter also puts the **board's** theme class on every element directly under `<body>`. It leaves `<html>` and `<body>` themselves alone: a class up there would reach into every frame, and a frame in the theme with no class could not undo it. The limit: a portal opened from a component inside a frame with its own theme shows in the board's theme, not the frame's. A native `<dialog>` or `popover` element drawn in place follows the frame, because it is still inside it.

## Tokens

Name the stylesheet that holds your design tokens, or a list of them, and Matter shows them in a Tokens tab in the left panel:

```ts
export default {
  components: "./src/components.tsx",
  setup: ["./src/index.css"],
  themes: [
    { name: "Light", class: "" },
    { name: "Dark", class: "dark" },
  ],
  tokens: "./src/styles/tokens.css",
};
```

The tab lists every custom property in those files (`--color-ink: #17233b`): each name, and under it its value in each place the file gives it one.

**Themes.** Values set in `:root`, `html`, `:host`, `*` or Tailwind's `@theme` block (any form, such as `@theme static`) are the page's own, and come first. Values set under another selector are kept apart from those. With two sets the values sit side by side in two columns, and with more they are listed one per line. A set is named after the theme it belongs to: `.dark`, `:root.dark`, `html.dark` and `:where(.dark)` all belong to the theme whose class is `dark`, and the page's own values belong to the theme whose class is empty. Any other selector, such as `[data-density="compact"]` or `.dark` inside an `@media` block, goes under its own text. An `@layer` block around the rules changes nothing.

**Groups.** The tokens are grouped by the file's own comments, and a group folds when you click its heading. A comment on a line of its own, directly above a token, heads the tokens that follow, until the next such comment or the end of the block. The heading is the comment's words up to the first period or colon. A comment after a value on the same line is a note about that one token.

```css
@theme {
  /* Surfaces: depth is tone, not shadow. */
  --color-page: #f6f4ee;
  --color-card: #ffffff;

  /* Text and line */
  --color-ink: #17233b;
  --color-line: #17233b26; /* the ink at 15% */
}
```

That file gives two groups, "Surfaces" and "Text and line".

**Editing.** A value that is a color, in any form the browser reads, including one that refers to another token, gets a swatch that opens a color picker. Every value can also be typed. The picker keeps how see-through the color is, and writes it the way the file does: hex stays hex, and `rgb()`, `hsl()` and `oklch()` stay as they are. Other values are text.

A change shows at once on every component on the board, and in every theme it applies to. **Nothing is written to your file until you press Save.** Until then the changed values are marked, the Tokens tab carries a dot, and the bottom of the left panel says how many there are, with Save and Revert, whichever tab is showing. Unsaved changes are kept in the browser, so they survive a reload. Revert drops them all.

**Save** writes each changed value into the file in the place of the old one. Comments, the order of things and the spacing stay exactly as they were, so the diff is the values you changed and nothing else. A value that would break the stylesheet (a stray `;` or `}`, a bracket or a quote left open) is refused.

Matter only ever writes to the stylesheets named in `tokens`, and only when you press Save. When one of those files changes on disk, the panel reads it again. An unsaved change to a token that is no longer in the file is dropped.

## The color behind a preview

A tile in the Components tab and an example in a component's details are painted with the page's own background, in the theme they are shown in: what your stylesheet sets on `<body>`. That is right for most components. One that lives on another surface in your app, a field on a sheet, a row in a sidebar, reads wrong there, so its definition can name what is behind it:

```tsx
{ name: "Reply Box", background: "var(--color-sheet)", render: () => <ReplyBox /> }
```

`background` is any CSS `background` value: a color, a custom property, a gradient. It is read inside the theme the preview is in, so a custom property that changes with the theme gives each theme its own color. Matter paints the whole tile and the whole example with it, edge to edge, so there is never a box inside a box. A value that comes to nothing, such as a custom property that does not exist, leaves the page's color.

It is for previews only. On a board a component is drawn bare: what is behind it there is whatever you put it on.

## The wrapper

`wrapper` names a file whose default export is a component. Matter draws it around every component instance: on a board, in a component's details and in the panel's tiles.

```ts
export default {
  components: "./src/components.tsx",
  wrapper: "./src/matter-wrapper.tsx",
};
```

It receives four props:

| Prop | |
|---|---|
| `children` | The component, in Matter's own box. Draw it once. |
| `definition` | The definition exactly as your file exported it, fields Matter does not know included. Around a [page](#pages) it is `undefined`. |
| `theme` | The theme the instance is shown in, `{ name, class }`, or `undefined` when the config lists no themes. Matter has already put the class on an element around the wrapper, so use this only when a provider needs to know. |
| `where` | Where the instance is drawn: `"board"` on a board, `"details"` in a component's details, `"tile"` in the Components tab. A component being placed counts as on a board. |

Use it for providers: a router, a query client, whatever your components need around them to run. `definition` carries your own fields, so a provider can be given what one component needs.

```tsx
// matter-wrapper.tsx
export default function Wrapper({ children }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
```

**Draw no surface.** A wrapper that draws a card or a padded box around every component puts a box inside the box Matter already shows it in, and on a board its padding makes the item larger than the component. A board is where screens are built: a frame is the page, and a window, a section or a card is a component placed on it like any other. To show a component on the color it sits on in your app, name it in the definition's [`background`](#the-color-behind-a-preview) and Matter paints the whole preview with it.

**Once around everything that goes together.** A component on a board is wrapped once, with all it holds inside. A [page](#pages) is wrapped once too, around everything in it, and then there is no one definition to hand over, so `definition` is `undefined`. Nothing is drawn around each held component, so providers reach all of them and no surface gets between a stack and its children.

**How it is laid out.** From the outside in: the box on the board, then what your wrapper draws, then Matter's own box, then the component.

- The outermost element your wrapper draws is stretched to fill the box on the board, so a surface covers all of it.
- Matter's box takes `width: 100%` and `height: 100%` of whatever is around it, and centers the component.
- So a wrapper with one element around `children`, padded or not, needs nothing more. If it nests more elements, each one has to pass the size down (`height: 100%`, or a flex or grid parent that stretches its child), or the component cannot follow the box's height.

## Component details

Click a component's tile in the Components tab and its details open in a panel beside it, with the board still in view. Or go straight to their address:

```
http://127.0.0.1:5300/your-project/?component=button
```

The name after `component=` is the definition's `id`. The address keeps the board you are on (`?board=inbox&component=button`), and the browser's Back and Forward buttons go from one component to the last.

The details show, from the definition alone:

- its `name`;
- the live component, from `render`;
- its `about`, and a field for each of its `controls`;
- every one of its `states` at once, each under its `label`;
- its [`props`](#props): each name, its type, its default and what it is for.

There is no file behind them and nothing to keep up to date. Save the definitions file and the open details change with it.

Each component in the details is drawn by your project, through your [wrapper](#the-wrapper) with `where` set to `"details"`, on the page's own background, at the `width` and `height` its definition names. A state too wide for one column takes two columns or the whole row, so a wide one is never squeezed. Nothing in the details is arranged, so every component there works as it does in your app: a state that is a closed menu can be opened.

While the details are open:

- the board under them still moves. Scroll or pinch over it, drag it, hold Space and drag, or use the hand tool and the zoom buttons, and the details stay open where they are. Scrolling over the details scrolls the details;
- nothing on the board can be changed until they are closed. A click on the board closes them and does nothing else, the way a click beside a menu closes the menu. So do the cross, Escape, and picking a tool that draws;
- a click on another tile shows that component, and the search still narrows the tiles;
- the details are in the board's theme. The theme can still be changed in the menu under the zoom percent, and the details change with the board at once.

Every picture in the details can be dragged onto the board. The live component at the top goes down with its controls as you have set them, and a state goes down as that state. While you drag, the details are out of the way and the component follows the pointer, drawn at the size it will have on the board. Let go on the board and it goes down there, selected and ready to move, and the details close. Over a page or a component that takes others it goes into that, as it does from a tile. Escape, or letting go anywhere else, gives it up, and the details come back as they were.

A click inside a picture still works the component: a switch flips, a field takes the caret, a menu opens. Only a press that travels picks it up. A text field, a slider and anything your component drags itself keep their own drag, so pick those up by the background around them.

Without a mouse, Tab to a picture and press Enter. The component starts in the middle of the window, and Enter puts it down where it is.

A drag from a tile does the same without opening the details: the component in its tile follows the pointer, drawn as it will be on the board, and goes down where you let go.

A right-click does it without a drag. On a tile the menu has **Add to board** and **Details**, and on a picture in the details it has **Add to board**: the component goes down in the middle of the view, selected, the way that tile or picture shows it. In a text field of your component the right-click is still the browser's own, and so is any right-click with `Shift` held.

## Parts: looking inside a component

A component on a board is one thing, and Matter still shows what it is built from. Select it and double click, and the selection goes to the **part** under the pointer: another of your components that this one draws, such as the Cards in a Job List, and then the Button in a Card. The same parts are under the component in the Layers list, and each component's details have a **Made of** list of them. A part is read and never changed, since it is set in your code. There is nothing to set up.

**What counts as a part.** A component that has a definition, drawn anywhere inside the component on the board. Everything else is passed over, and what it draws moves up a level: plain elements, helpers with no definition, links and context providers. A component in `memo` or `forwardRef` counts as itself.

**A helper that has a definition** can say it is no part. A scroll area or a tooltip is around something in most components, so each one would be a level to go through. Give its definition `part: false`, and it is passed over like a helper with no definition, with what is in it moving up a level. It stays a component everywhere else: in the Components list, on a board, in its own details.

```tsx
{ name: "Scroll Area", part: false, render: (values) => <ScrollArea {...values} /> }
```

**How Matter tells which component is which.** By the component itself, not by its name. Matter learns each definition's component from what its `render` and its `states` return: the first of your components in there, looking past plain elements and providers that hold one thing.

```tsx
{ name: "Button", render: (values) => <Button {...values} /> }             // Button
{ name: "Card", render: () => <div className="p-4"><Card title="Hi" /></div> }  // Card
```

Three things follow:

- A definition whose `render` returns only plain elements has no component to learn, so it is never found as a part. Give what it draws a component of its own.
- When two definitions show the same component (a "Primary Button" and a "Button", both `<Button>`), its parts are named after the first of them, unless one is named after the component.
- To learn this before anything is on a board, Matter calls each `render` once, off screen, with its controls as they start. A `render` should have no side effects, as in any React code.

**What a part shows.** Its definition's name, and what it says. That comes from the props it was given: `name`, then `title`, then `label`, then any other prop that holds words, then `children` when they are words. A prop that is one of a few choices does not count: one with a select control, or one with no control that reads as a name from code, a path or a number, such as `ml`, `ghost`, `/jobs/3` or `9:30`. With no words among its props, a part says the first words it draws, or else its placeholder, `aria-label` or `alt`. Its properties list the props it was given, as plain text:

| A prop that is | Reads |
|---|---|
| Words or a number | As they are |
| One of the options of that component's select control | As words: `secondary` reads "Secondary" |
| `true` or `false` | "On", "Off" |
| `children` that are words | Named "Text" |
| `children` or any other prop that holds components | Their names: "Badge, Button". The same one several times in a row is said once: "Item x 7". For `children` the row is named "Main" |
| A list | Its first words, up to five, or else "40 items" |
| An object | Its `label`, `title` or `name`, when it has one |
| A function, `style`, `className`, `ref`, `key`, or nothing | Left out |

**What is not a part.** Only what is drawn: a closed menu or dialog has no parts until it opens. A component you put into another on the board is an item of the board, not a part: it stays blue, and you edit it as always.

**A long list.** Many rows of one component are each a part, with its own words. Layers shows the first five of a run and then one row for the rest.

**Nothing is saved.** Parts are read from the page as React draws it and are never written to the board file. Matter reads them from React's own records of what it drew, which are not a public API. If a later React moves them, components show no parts and everything else works as before.

## Types, if you want them

The objects above are all Matter needs. If you would like your editor to check them and Matter is installed in your project, it exports helpers:

```ts
import { component, defineConfig, select, text, toggle, type WrapperProps } from "matter-canvas";

export default defineConfig({ components: "./src/components.tsx" });

component({
  name: "Button",
  controls: { kind: select(["primary", "secondary"]), label: text("Send"), disabled: toggle() },
  render: ({ kind, label, disabled }) => <Button kind={kind} disabled={disabled}>{label}</Button>,
});

// With `slots`, `render` knows the names: `slots.children` here, and nothing else.
component({
  name: "Stack",
  slots: ["children"],
  render: (values, set, slots, where) => <Stack>{slots.children}</Stack>,
});

// The wrapper's props. Give it your own definition type when it holds fields of your own.
export default function Wrapper({ children, where }: WrapperProps) { ... }
```

## A project that already has a gallery

If your app already keeps a list of component examples for a gallery page, point `components` at it. Matter reads any export that is a list of objects with a `name` and a `render` or `states`, and ignores fields it does not know. You may not need to write anything new.

[Component details](#component-details) can then stand in for the gallery page itself: every component gets details with their own link, drawn through your wrapper, so the app can keep the list of definitions and drop the page that showed them.

## How components are drawn, and what that means

Matter's own interface lives in a shadow root, so your CSS cannot reach it and its CSS cannot reach your components. Your components are drawn by your own copy of React into ordinary elements on the same page, and shown through the canvas. That keeps them fast and exactly as styled, with these limits:

- **On the board a screen is not a real viewport.** A component inside a phone-sized screen still sees the browser window's width, so `@media` queries answer for the window. Container queries work as usual. In Preview a page runs in a document of its own, the size of its device, and there they answer for the screen.
- **Menus, dialogs and toasts stay in the screen when you use it.** In Preview, a screen that is a page is run in a document of its own, the size of its device. What your components put over the page (a portal to `<body>`, `showModal`, a popover, `position: fixed`, `100vw`) stays inside the screen, is scaled with it and wears the screen's theme. Your components need no change for this. A component put straight on the board or on a plain screen, outside a page, still opens them over the window, not scaled, and in the board's theme.
- **It is not a sandbox.** Your components run in the page, as they do in your app.
- **On the board a component is an object until you use it.** A press anywhere on it selects it and a drag moves it; nothing inside it reacts, and Tab passes it by. Preview (`P`, or the button beside a screen's name) shows one screen alone and uses every component on it as you would in your app. `Escape` goes back. Nothing done in Preview is saved. A double click on the board never uses a component: it goes in to look at its [parts](#parts-looking-inside-a-component), or types its words.
- **Words in a component cannot be selected** on the board, so a drag never leaves text highlighted. Text boxes work as usual.
- **Words from a text control are typed where they are drawn.** A double click on them puts a caret in them, and each keystroke is the control's value. Matter finds them by looking for text that reads exactly what the control holds, so draw the value as it is: `{label}`, not `` {`${label}!`} `` or `{label.trim()}`. When two text controls of one component hold the same words, Matter cannot tell which were drawn, and the double click goes in to the component's parts as it does anywhere else on it.

## When something is off

- **The panel says no components.** Check the path in `components`, and that the file exports a list. The terminal prints the file Matter is reading when it starts.
- **A component has no styles.** Add your global stylesheet to `setup`.
- **A component throws.** The instance shows the error in its place. The rest of the board keeps working.
- **A provider is missing.** Add a `wrapper`.
- **A component is a sliver, or does not follow its box.** See [The box](#the-box-size-and-resizing): name a `width` in its definition, and a `height` to follow the height.
- **A component will not go into another.** The one it is dropped on needs `slots`, and its `render` has to put `slots.children` somewhere. A named state takes nothing.
- **A component in a stack ignores the stack's gap or alignment.** Its `render` draws something around it. See [Layout comes from your components](#layout-comes-from-your-components).
- **A component in a dark frame is still light.** Your dark values are tied to `<html>` or to the computer's setting. See [Themes](#themes).

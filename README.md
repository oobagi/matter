# Matter

A small canvas for any codebase. Sticky notes, text, pictures, sections and screen frames, and next to them your project's own UI components, live and clickable.

Use it for mood boards, inspiration, wireframes, notes, and for sketching a screen out of the components you already have. It runs on your machine, opens in your browser, and keeps every board as a plain JSON file inside your project.

**Status:** early. It works, it is not on npm yet, and the format may still change.

## Start

Matter needs Node 22 or newer. Until it is on npm, add it to your project from GitHub, at a commit you choose:

```sh
pnpm add -D "github:oobagi/matter#<commit>"
pnpm exec matter
```

It builds itself as it installs. pnpm runs a build from a git address only when you allow it, so put this in `pnpm-workspace.yaml` first:

```yaml
allowBuilds:
  "matter-canvas@git+https://github.com/oobagi/matter.git": true
```

With npm the same address works: `npm install -D "github:oobagi/matter#<commit>"`.

Or run it from a clone, on any folder:

```sh
git clone https://github.com/oobagi/matter
cd matter
pnpm install
node bin/matter.js ../your-project
```

It prints a link, `http://127.0.0.1:5300` by default. Open it.

```
matter [folder] [--port 5300] [--open]
```

To look around without a project of your own, `pnpm sample` in a clone opens the small app in `examples/sample-app`.

## What is on a board

| | |
|---|---|
| **Note** | A sticky note in one of six colors. It starts square, grows with what you type, and its words step down in size as they fill it. |
| **Text** | A line or a paragraph, in four sizes. |
| **Picture** | Paste one or drop one. Or put down an empty picture with the Image tool and choose a file for it when you have one. It is saved into the project. |
| **Section** | A labeled area. Move it and everything inside comes along. Click anywhere in it to select it. |
| **Frame** | A screen, in the size of a desktop, a tablet or a phone. It carries what is inside, like a section. Switch Page on and it holds your components the way a real screen does. |
| **Shape** | A rectangle, a rounded rectangle, an ellipse, a diamond, a parallelogram or a cylinder, with words inside. Enough for a flow chart. |
| **Connector** | A line that is straight, bent at right angles or curved, with a choice of what is drawn at each end. Drawn anywhere, or dragged off the dot beside a selected item. An end put on a note, a text, a shape, a picture or a component attaches to it, or to one of its sides, and follows it. Hold `Cmd` to leave it where you put it. Double click it to type a label on the line. |
| **Component** | One of your project's own components, running. Move and resize it like anything else, change its controls, and use it when you want to. |

A project can have as many boards as you like. Changes save by themselves.

Select a note, a text, a shape, a connector or a section and a small bar appears over it with what can be changed about its look: its color, its text size, and for a shape or a connector its kind, fill, border, thickness and ends.

The left panel has a tab for each thing a project brings. **Layers** lists the boards, and under them everything on the open board, front to back, with what is inside a section or a frame nested under it. Click a row to select the item and bring it into view, double click to rename it, and drag it to change the order or to move the item into or out of a section or a frame. **Components** holds your project's components. **Tokens** holds its design tokens, once your config names them. Any section heading in a panel folds when you click it, and the button at the top right of a panel rolls it up out of the way. Drag the inner edge of either side panel to make it wider, and double click the edge to put it back. The width is kept in this browser.

The toolbar starts with a switch between **Edit** and **Interact**. In Edit, a component is an object: a press on any part of it picks it up, and nothing inside it reacts. In Interact (`P`), every component takes the pointer and the keyboard as it would in the app, and a drag anywhere else moves the view. Using a component is what Interact is for: in Edit a double click goes in to [look at what it is built from](#looking-inside-a-component), or types its words. `Escape` goes back to Edit. Interact is a run of the screen, not a change to it: a switch you flip or a field you fill there is never saved, and back in Edit everything is as you designed it. In Interact each screen runs in a frame of its own, the size of its device, so a menu, a dialog or a toast a component opens stays inside the screen and is scaled with it. `Escape` closes what is open in the screen first. A component can be linked to a frame: pick the frame beside **Link** in the right panel, and in Interact a click on the component goes there, so a few frames click through like the app. A link wins: a linked component does nothing of its own when clicked, so clicking through never changes the board. A double click on a component's words types them right there, when they come from one of its text controls: `Enter` is done and `Escape` puts them back.

Pick a tool that puts something down and its footprint follows the pointer, at the size a click gives it. Click to put it there, or drag to draw it to size.

A click on the empty part of a section or a frame selects it. A drag from there draws a selection box, as on the bare board, so what is inside can be swept up. Once the section is selected the same drag moves it, and its name always does.

Along the bottom, the tools are in the middle and the zoom, the theme and the shortcuts are in the right corner. `Cmd \` hides everything but the board, and brings it back as it was.

As you drag or resize, edges and centers snap to what is nearby and a line shows what they are lined up with. A box also snaps to the spot that leaves equal gaps between its neighbors. Hold `Cmd` to turn snapping off.

## Your components

Matter shows a project's components when the project tells it where they are. Add a `matter.config.ts` next to your `vite.config.ts`:

```ts
export default {
  components: "./src/components.tsx",
  setup: ["./src/index.css"],
};
```

and export a list of plain objects from that file:

```tsx
import { Button } from "./ui/Button";

export default [
  {
    name: "Button",
    group: "Controls",
    controls: {
      kind: { type: "select", options: ["primary", "secondary"], value: "primary" },
      label: { type: "text", value: "Send quote" },
    },
    render: ({ kind, label }) => <Button kind={kind}>{label}</Button>,
    states: [{ label: "Disabled", node: <Button disabled>Label</Button> }],
  },
];
```

Each one shows up in the Components tab of the left panel as a tile with the component itself in it. Drag a tile onto the board, or click it to look at the component first. Select a component on the board to change its controls or switch to one of its named states. The right panel holds only what can be changed. What the component is for, its states and its props are in its details, which the button beside its name opens.

Components are drawn by your project's own Vite, with your CSS, fonts, Tailwind, path aliases and plugins, so they look the way they do in your app. Edit a component's source and it updates on the board without a reload.

A component on the board sits in a box you can resize from its edges and corners. A component that fills its container follows the box, and one with its own size keeps it. Resizing reflows it and never scales it.

### Building a screen

A screen in your app is components inside components, and a board builds one the same way. A definition lists the places that take other components:

```tsx
{
  name: "Stack",
  controls: { direction: { type: "select", options: ["column", "row"], value: "column" } },
  slots: ["children"],
  render: ({ direction }, set, slots) => <Stack direction={direction}>{slots.children}</Stack>,
}
```

Name that component in `matter.config.ts` and Matter builds screens with it:

```ts
export default {
  components: "./src/components.tsx",
  layout: "Stack",
};
```

- **The Frame tool makes a screen**: a page with a stack already in it, filling it. Drop a component on the screen and it lands in the stack. The same button makes a plain frame to sketch in, or a stack on its own to build with.
- **Select a stack and a Layout section is first in the right panel**: across or down, a grid of nine places to put what it holds, space between, stretch, gap and padding. Every one sets a prop of your component, and offers only the values your component allows. Select something inside a stack and the same place says how much room it takes: hug, or fill.
- **`Shift A` wraps the selection in a stack**, running the way the pieces sit. `Alt Shift A` unwraps it. `Shift A` on a plain frame turns it into a screen.
- **Click picks the outer layer, double click goes in.** A click on a screen picks the stack under the pointer, not the button deep inside it. Double click to go one layer in, and once you are inside, a click picks the things beside it. `Escape` goes back out a layer at a time, and `Cmd` click picks the deepest thing straight away. Pointing at the screen outlines exactly what a click would pick.
- **Drag to place.** A line shows where a thing would go among its neighbors, in the stack it is over. Arrow keys step it along its stack. The Layers list shows which way each stack runs, and a drag there reorders and moves between stacks too.

With no `layout` in the config, select a frame and switch **Page** on, then drag a stack into it and components into the stack. Layout is your own components all the way down: the gaps, the padding and the type styles on a page are the ones your code has, and nothing on it is a number only Matter knows. More in [docs/components.md](docs/components.md#layout-comes-from-your-components).

A page is also a file of your own code. Select the page, and next to **Export** choose **Copy** or **Download**:

```tsx
import { Button } from "@/ui/Button";
import { Stack } from "@/ui/Stack";
import { Text } from "@/ui/Text";

export function Inbox() {
  return (
    <Stack padding="medium">
      <Text variant="title">Open quotes</Text>
      <Button kind="secondary">Follow up</Button>
    </Stack>
  );
}
```

It is the same components with the same props, children and words, each imported from the module your definitions import it from. Matter never puts the file in your project: you do. What it leaves out is listed at the top of the file. More in [docs/components.md](docs/components.md#a-page-as-code).

### Component details

Click a tile and that component's details open beside the Components tab, made from its definition: the live component, what it is for, its controls, every state at once with its name, and its props. Click another tile to look at another one. The board under the details still moves: scroll, pinch or drag it to look around, and the details stay open. A click on the board, or Escape, closes them.

Drag any picture in the details onto the board. The live component at the top goes down as you have set it, and a state goes down as that state. The details get out of the way while you drag, and the component follows the pointer at its real size, as one dragged from a tile does. Let go on the board and it goes down there, and the details close. Press Escape, or let go anywhere else, and the details come back as they were. A click inside a picture still works the component: only a drag picks it up. With the keyboard on a picture, Enter picks it up and Enter again puts it down.

Each component's details have a link, so you can send one or bookmark it:

```
http://127.0.0.1:5300/?component=button
```

There is nothing to keep up to date: change the definitions file and the details change with it.

### Looking inside a component

A component on a board stays locked, and you can always go in and look. Select it and double click: the selection goes to the **part** under the pointer, which is another of your components that this one draws, such as a Card in a Job List. Double click again for the Button in that Card. `Escape` comes back out a level at a time, `Tab` goes to the part beside, and `Cmd` click goes straight to the deepest part. Pointing shows what the next click or double click would pick.

A part has a purple line and a lock on its name, because it is read and never changed: it is set in your component's code. The right panel says what it is part of and the values it was given, as plain text, and **Details** opens that component's details (`Alt O`). Delete, a drag and the arrow keys do nothing, and say why: "Card is part of Job List".

The Layers list has the same parts under each component, folded shut until you open them, each with its name and what it says: "Button Unpaid", "Card Maple removal". A long run of one component shows five and then "35 more".

A component's details have a **Made of** list: each of your other components it draws, with a press to go to that one's details.

Only components that have a definition count as parts. Helpers, wrappers, links and providers are passed over, and what is in them moves up a level. A helper that does have a definition, such as a scroll area or a tooltip, can say `part: false` to be passed over too. There is nothing to set up, and nothing about parts is saved in the board file. More in [docs/components.md](docs/components.md#parts-looking-inside-a-component).

### Themes and tokens

Two more lines in the config bring in your themes and your design tokens:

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

With **themes**, the bar in the bottom right corner gets a theme button for the board: with two themes, one press goes from light to dark and back. A frame or a section can be given its own theme, so light and dark sit side by side. A component's details have a theme button of their own: looking at a component in dark never changes a board.

With **tokens**, the left panel gets a Tokens tab: every custom property in that stylesheet, grouped by the file's own comments, with its value in each theme. Colors have a swatch and a picker. A change shows on every component at once, and Save and Revert stay at the bottom of the panel, on every tab, until it is saved. Save writes the changed values back into the file in place, with its comments, order and spacing untouched. Revert drops what is not saved.

The whole format is in [docs/components.md](docs/components.md). There is nothing to install in your project: the config and the definitions are plain objects.

## Boards are files

```
your-project/
  matter/
    boards/inbox-ideas.json
    assets/screenshot.png
```

```json
{
  "version": 1,
  "name": "Inbox ideas",
  "items": [
    { "id": "note-1", "type": "note", "x": 0, "y": 0, "w": 220, "h": 220, "color": "yellow", "text": "Try the draft as a message" },
    { "id": "shot", "type": "image", "x": 260, "y": 0, "w": 480, "h": 300, "src": "assets/screenshot.png" },
    { "id": "send", "type": "component", "x": 260, "y": 340, "component": "button", "values": { "label": "Send" } }
  ]
}
```

One item per line, so a diff reads well. Commit the folder or ignore it, as you like.

Matter watches these files. Edit one by hand, or have an agent write one, and the open browser shows the change at once. Opening a board never rewrites its file: one laid out by hand stays as it is until something on the board changes. The format is in [docs/board-format.md](docs/board-format.md).

## Shortcuts

| | |
|---|---|
| Select, Hand | `V`, `H` |
| Interact, and back to Edit | `P`, `Escape` |
| Note, Text, Shape, Connector, Section, Frame, Image | `N`, `T`, `R`, `A`, `S`, `F`, `I` |
| Pan | Scroll, or hold `Space` and drag |
| Zoom | Pinch, or `Cmd` and scroll. `Cmd +`, `Cmd -`, `Cmd 0` for 100% |
| Zoom to fit, zoom to selection | `Shift 1`, `Shift 2` |
| Undo, redo | `Cmd Z`, `Shift Cmd Z` |
| Copy, cut, paste, duplicate | `Cmd C`, `Cmd X`, `Cmd V`, `Cmd D` |
| Select all, delete | `Cmd A`, `Delete` |
| Type in the selected note or text, or choose a file for the selected empty picture | `Enter`, or double click |
| Go into what is selected, one layer at a time, and on into the parts a component draws | `Enter`, or double click |
| Go out to what holds it | `Shift Enter`, `Escape` |
| The next one beside it, the one before | `Tab`, `Shift Tab` |
| Pick the deepest thing under the pointer | `Cmd` click |
| Type a component's words where they are | Double click the words |
| Open the details of the selected component, or of the selected part's component | `Alt O` |
| Nudge, or step a component along the stack it is in | Arrow keys, with `Shift` for 10 |
| Wrap the selection in a stack, unwrap a stack | `Shift A`, `Alt Shift A` |
| Drag straight, drag without snapping | Hold `Shift`, hold `Cmd` |
| Leave a dragged component on the board, over a page or a stack | Hold `Cmd` as you let go |
| Give up a drag | `Escape` |
| Align left, right, top, bottom | `Alt A`, `Alt D`, `Alt W`, `Alt S` |
| Align centers, middles | `Alt H`, `Alt V` |
| Bring to front, send to back | `]`, `[` |
| Hide everything but the board, and show it again | `Cmd \` |
| Hide the left panel | `Shift Cmd \` |
| Show all the shortcuts | `?` |

On Windows and Linux, `Ctrl` stands in for `Cmd`.

## What it does not do

Matter stays small on purpose.

- It does not change your code. The one exception is the one you ask for: Save for the design tokens writes the values you changed into the token stylesheets your config names. An exported page is copied or downloaded, never written into the project.
- The board is the source and the code comes from it. A change to the exported file does not come back to the board.
- No accounts, no cloud, no multiplayer. It is one person on one machine.
- No app to install. It is a local server and a browser tab.
- Components need a Vite project with React. Notes, pictures and frames work in any folder.

How it is built, and why, is in [SPEC.md](SPEC.md).

## Working on Matter

```sh
pnpm install   # also builds dist/
pnpm check     # types, lint and tests
pnpm sample    # build, then open the sample app
```

## License

[AGPL-3.0](LICENSE).

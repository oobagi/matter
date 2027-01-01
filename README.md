# Matter

A small canvas for any codebase. Sticky notes, text, pictures, sections and screens, and next to them your project's own UI components, live and clickable.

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

It prints a link, such as `http://127.0.0.1:5300/your-project/`. Open it.

To look around without a project of your own, `pnpm sample` in a clone opens the small app in `examples/sample-app`.

### Running Matter

One small server, the hub, serves every project at one address. The first `matter` you run is the hub, and stays in that terminal until you press `Ctrl+C`. Run `matter` on another folder and it adds that project to the hub, prints its link and is done. The hub's own address, `http://127.0.0.1:5300`, is the home page: every project and its boards, what is running and what it costs, with a button for a new board and one to stop a project.

| | |
|---|---|
| `matter [folder]` | Open a project in the hub and print its link. Starts the hub if none is running. `--open` opens the link in your browser. |
| `matter status` | What is running, where, how much memory it holds and when it will sleep. `--json` prints the same for a script. |
| `matter stop [name or folder]` | Put one project to sleep. With no name, stop the hub and everything it started. |
| `matter hub` | Run only the hub. |
| `matter [folder] --port <n>` | Serve one project by itself on a port of its own, with no hub. |

A project only runs while it is used. Opening its link starts it, and five minutes after its last window is closed it is stopped. A window that has been out of sight for ten minutes counts as closed, and picks up where it was when you come back to it. The projects the hub knows are listed in `~/.matter/projects.json`.

On a Mac the hub can start by itself:

```sh
matter install
```

macOS then holds the address, starts the hub the first time you open a link, and the hub stops when nothing is open. `matter uninstall` undoes it. The hub started this way writes what it has to say to `~/.matter/hub.log`.

### On a phone

Matter works by touch in a phone's browser. One finger moves the view and two fingers zoom it. A tap picks a thing, and a drag moves what is already picked, so looking around never moves anything by accident. A finger held still opens the menu a right-click opens, and two taps go in to a note's words. The board's name at the top left opens the panel with your components and layers, and a tap on a component adds it to the screen in view. The tools are at the bottom, and Undo, the zoom and Preview are at the top right.

A phone cannot reach `127.0.0.1` on your computer, so start Matter with `--host`:

```sh
matter --host
```

This serves one project by itself, without the hub. It then prints a second link, for other devices on the same Wi-Fi. Both links carry a key that is new each time Matter starts, and nothing is answered without it: no page, no source file, no board and no save. Anyone on that Wi-Fi who has the link can see and change the project until Matter is stopped, so keep the link to yourself. Without `--host`, Matter listens to your computer only.

A board open on two devices shows on each what was saved on the other. Change it on one at a time: a save is the whole board, so of two changes made in the same moment the later one stays.

## What is on a board

| | |
|---|---|
| **Note** | A sticky note in one of six colors. It starts square, grows with what you type, and its words step down in size as they fill it. |
| **Text** | A line or a paragraph, in four sizes. |
| **Picture** | Paste one or drop one. Or put down an empty picture with the Image tool and choose a file for it when you have one. It is saved into the project. |
| **Section** | A labeled area. Move it and everything in it comes along. Click anywhere in it to select it. |
| **Screen** | A screen of your app, in the size of a desktop, a tablet or a phone. It carries what is inside, like a section, and holds your components the way a real screen does. |
| **Shape** | A rectangle, a rounded rectangle, an ellipse, a diamond, a parallelogram or a cylinder, with words inside. Enough for a flow chart. |
| **Connector** | A line that is straight, bent at right angles or curved, with a choice of what is drawn at each end. Drawn anywhere, or dragged off the dot beside a selected item. An end put on a note, a text, a shape, a picture or a component attaches to it, or to one of its sides, and follows it. Hold `Cmd` to leave it where you put it. Double click it to type a label on the line. |
| **Component** | One of your project's own components, running. Move and resize it like anything else, change its controls, and use it when you want to. |

A project can have as many boards as you like. Changes save by themselves. Boards are listed in the order you put them in: drag one to move it, and a new one goes last. The button at the end of a board's row renames it, duplicates it or deletes it, and so does a right-click on the row. A deleted board says so in a note with Undo, and its file is kept in `matter/.trash/` either way.

Select a note, a text, a shape, a connector or a section and a small bar appears over it with what can be changed about its look: its color, its text size, and for a shape or a connector its kind, fill, border, thickness and ends.

The left panel has a tab for each thing a project brings. **Components** holds your project's components, and is where a board opens. **Layers** lists the boards, and under them everything on the open board, front to back, with what is inside a section, a screen or a group nested under it. Click a row to select the item: `Shift` click selects every row from the last one picked to that one, and `Cmd` click adds one row or takes it away. A click never moves the view. Double click a row's icon to zoom to the item, and its name to rename it. Selecting something on the board opens the list down to its row. Drag a row to change the order or to put the item into or out of a section, a screen or a group, and hold it near the top or bottom of the list to scroll. A drag in the list never moves anything on the board: only the order inside a screen's row or column is the layout itself. With something selected, the rows of what it holds are lightly tinted. The button at the top right of the list, Collapse layers, folds everything shut but the way down to what is selected.

Each row has a padlock and an eye at its end, shown on the row under the pointer, on a selected row, and for as long as either is on. **Lock** something and it cannot be picked or moved on the board, and neither can what it holds: a press goes through it to whatever is behind. It can still be picked in the list. **Hide** something and it is not drawn, its row is gray, and in a layout it takes no room. Hidden things are left out of Preview and out of a screen's code. Both are in the right-click menu too, and both are kept in the board file. The list is the order things are painted in: a row is in front of every row under it, whatever kind of thing it is, and what a section or a screen holds is always in front of it. **Tokens** holds its design tokens, once your config names them. Any section heading in a panel folds when you click it, and the button at the top right of a panel rolls it up out of the way. Drag the inner edge of either side panel to make it wider, and double click the edge to put it back. The width is kept in this browser.

On the board a component is an object: a press on any part of it picks it up, and nothing inside it reacts. A double click goes in to [look at what it is built from](#looking-inside-a-component), or types its words when they come from one of its text controls: `Enter` is done and `Escape` puts them back.

**Preview** is where a screen is used. Press the play button in the bottom right corner (`P`), or the one beside a screen's name, and that screen is shown alone, fitted in the window, with the panels out of the way. Every component takes the pointer and the keyboard as it would in the app. The screen runs in a frame of its own, the size of its device, so a menu, a dialog or a toast a component opens stays inside the screen and is scaled with it. Preview is a run of the screen, not a change to it: a switch you flip or a field you fill there is never saved. **Back to editing** or one `Escape` puts the board, the view and the selection back as they were. An `Escape` that closes a menu or a dialog in the screen is the screen's, and Preview stays. On a board with no screens, Preview runs the whole board where it is.

A component can be linked to a screen: pick the screen beside **Link to** in its properties, and in Preview a click on the component goes there, so a few screens click through like the app. A link wins: a linked component does nothing of its own when clicked, so clicking through never changes the board.

Pick a tool that puts something down and its footprint follows the pointer, at the size a click gives it. Click to put it there, or drag to draw it to size.

A click on the empty part of a section or a screen selects it. A drag from there draws a selection box, as on the bare board, so what is inside can be swept up. Once the section is selected the same drag moves it, and its name always does.

What is in a section or a screen is kept, as in Figma, and does not change because a thing was nudged over an edge. Let go of a drag and the thing is in the section or screen under the pointer, if it fits there, on top of what that holds. Hold `Space` as you let go to keep it in what it was in. The arrow keys take a thing out only once it is wholly outside, and into a section once it is wholly inside one. A section that you draw, move or resize takes in what it comes to cover. `Delete` on a section deletes what is in it, and `Cmd Delete` takes the section away and leaves what was in it where it is. `Shift Enter` goes from a thing to the section it is in, and `Enter` on a section goes in.

**Group** two or more things with `Cmd G`. A click on any of them then picks the whole group, which moves, copies, deletes and sizes from its corners as one. Double click, or press `Enter`, to go in and work on one thing, and `Escape` to come back out. `Cmd` click picks the thing itself. `Shift Cmd G` takes the group apart. In Layers a group is one row with its things under it, and dragging a row into or out of it moves nothing on the board. Things in a screen's layout are kept together with Wrap instead.

**Right-click** anything for a menu of what can be done with it: a thing on the board, a row in Layers, a board, a component's tile or a picture in its details. It selects what a click there would, and what is already selected stays selected with everything beside it. On the bare board the menu has Paste here, Select all and the zooms. Only what can be done is listed, with its key beside it. Paste here puts things where the pointer was, and a component pasted over a screen goes into the screen's layout. `Shift` with a right-click opens the browser's own menu instead, and so does a right-click where words are typed, on the Tokens tab and all through Preview.

Along the bottom, the tools are in the middle and the zoom, the theme and the shortcuts are in the right corner. `Cmd \` hides everything but the board, and brings it back as it was.

After a change that takes a lot with it, such as deleting a screen with everything in it, a note at the bottom says what happened and has an **Undo** button for a few seconds. `Cmd Z` does the same at any time.

As you drag or resize, edges and centers snap to what is nearby and a line shows what they are lined up with. A box also snaps to the spot that leaves equal gaps between its neighbors. Hold `Cmd` to turn snapping off.

## Your screens

A screen is a file of your project, and Matter shows the file. Nothing about it is kept in a board.

- **Your app's screens.** Name the folder they are in (`screens: "./src/screens"` in `matter.config.ts`) and every component a file in it exports is listed under **Screens**.
- **Drafts.** A screen that is not in the app yet goes in `matter/drafts/`, beside the boards, and is listed under **Drafts**. It is a normal `.tsx` file built from your own components. When it is right, move the file into the app.

Drag one onto a board and it is there live, in a frame the size of a desktop. Edit the file, by hand or with an agent, and the board follows as you save. Add a file and it is in the list. A file that exports three components is three screens, which is how three states of one screen are written:

```tsx
// matter/drafts/Inbox.tsx
export default function Inbox() { ... }
export function InboxEmpty() { ... }
```

So to try an idea, ask for a file. There is no format to learn for it.

## Your components

Matter lists a project's components by itself. It looks in `src/components`, `components` and `src/ui`, and shows every component a file there exports. To name the folder yourself, and to load your stylesheet, add a `matter.config.ts` next to your `vite.config.ts`:

```ts
export default {
  components: "./src/ui",
  setup: ["./src/index.css"],
};
```

The controls of each component are read from its props, as the file writes them: a union of names is a choice, a boolean is a switch, a string is words to type, and each starts at the value the component gives it. There is nothing to write a second time.

```tsx
export function Button({ kind = "primary", disabled = false, children }: { kind?: "primary" | "secondary"; disabled?: boolean; children: ReactNode }) { ... }
```

Only what the file itself says is read. A prop whose type is imported from another file gets a control when the value it starts at says what it is.

**When you want more than that**, such as named states or sample content, name a file of definitions as well (`components: ["./src/ui", "./src/components.tsx"]`) and export a list of plain objects from it. A component with a definition is listed once, as its definition:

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

Each one shows up in the Components tab of the left panel as a tile with the component itself in it. Drag a tile onto the board, or click it to look at the component first. Select a component on the board and a small bar opens by it. **Properties**, at the end of the bar, is where you change its controls or switch to one of its named states. What the component is for, its states and its props are in its details, which **Details** on the same bar opens.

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

- **The Screen button makes a screen** (`F`): one press puts down a desktop-sized screen beside the last one, with a column already filling it. Drop a component on the screen and it lands in that column. The screen's own layout is never a thing to pick: it has no row in Layers, and its direction, gap and padding are in the screen's panel.
- **Row and Column are the first two tiles in the Components tab.** They are your layout component, set to run across or down. Drag one in to build with.
- **Select a row or column and Layout is first in its properties**: across or down, a grid of nine places to put what it holds, space between, stretch, gap and padding. Every one sets a prop of your component, and offers only the values your component allows. Under it, **Size** has its width and its height: a number you can type, and Fixed, Hug or Fill. Everything inside one has the same two rows, whatever props it has.
- **`Shift A` wraps the selection in a row or column**, running the way the pieces sit. `Alt Shift A` unwraps it, and so does the Unwrap button beside Layout. A screen from an older board that has no layout yet shows **Layout: Add** in its panel, which does the same for the whole screen.
- **Click picks the outer layer, double click goes in.** A click on a screen picks the row or column under the pointer, not the button deep inside it. Double click to go one layer in, and once you are inside, a click picks the things beside it. `Escape` goes back out a layer at a time, and `Cmd` click picks the deepest thing straight away. Pointing at the screen outlines exactly what a click would pick.
- **Drag to place.** A line shows where a thing would go among its neighbors, with the name of what would take it, and the thing you are dragging steps aside so the line is in the clear. Arrow keys step it along its row or column. The Layers list names each one Row or Column, and a drag there reorders and moves between them too.

With no `layout` in the config, a screen is a plain frame: components sit on it where you put them, and there are no Row and Column tiles. Layout is your own components all the way down: the gaps, the padding and the type styles on a screen are the ones your code has, and nothing on it is a number only Matter knows. More in [docs/components.md](docs/components.md#layout-comes-from-your-components).

A screen is also a file of your own code. Select the screen, and under **Code** on its bar choose **Copy code** or **Download code**:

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
http://127.0.0.1:5300/your-project/?component=button
```

There is nothing to keep up to date: change the definitions file and the details change with it.

### Looking inside a component

A component on a board stays locked, and you can always go in and look. Select it and double click: the selection goes to the **part** under the pointer, which is another of your components that this one draws, such as a Card in a Job List. Double click again for the Button in that Card. `Escape` comes back out a level at a time, `Tab` goes to the part beside, and `Cmd` click goes straight to the deepest part. Pointing shows what the next click or double click would pick.

A part has a purple line and a lock on its name, because it is read and never changed: it is set in your component's code. **Properties** says what it is part of and the values it was given, as plain text, and **Details** opens that component's details (`Alt O`). Delete, a drag and the arrow keys do nothing, and say why: "Card is part of Job List".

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

With **themes**, the menu under the zoom percent in the bottom right corner lists them for the board. With two themes, `Option M` goes from light to dark and back. A screen or a section can be given its own theme, so light and dark sit side by side. A component's details are shown in the board's theme.

With **tokens**, the left panel gets a Tokens tab: every custom property in that stylesheet, grouped by the file's own comments, with its value in each theme. Colors have a swatch and a picker. A change shows on every component at once, and Save and Revert stay at the bottom of the panel, on every tab, until it is saved. Save writes the changed values back into the file in place, with its comments, order and spacing untouched. Revert drops what is not saved.

The whole format is in [docs/components.md](docs/components.md). There is nothing to install in your project: the config and the definitions are plain objects.

## Boards are files

```
your-project/
  matter/
    boards/inbox-ideas.json
    boards.json
    assets/screenshot.png
```

```json
{
  "version": 2,
  "name": "Inbox ideas",
  "items": [
    { "id": "note-1", "type": "note", "x": 0, "y": 0, "w": 220, "h": 220, "color": "yellow", "text": "Try the draft as a message" },
    { "id": "shot", "type": "image", "x": 260, "y": 0, "w": 480, "h": 300, "src": "assets/screenshot.png" },
    { "id": "send", "type": "component", "x": 260, "y": 340, "component": "button", "values": { "label": "Send" } }
  ]
}
```

One item per line, so a diff reads well. `boards.json` is the order the boards are listed in, and is written once you move, make or copy one. Commit the folder or ignore it, as you like.

Matter watches these files. Edit one by hand, or have an agent write one, and the open browser shows the change at once. Opening a board never rewrites its file: one laid out by hand stays as it is until something on the board changes. The format is in [docs/board-format.md](docs/board-format.md).

## Shortcuts

Everything a button does has a key. Hold `Option` and the keys that go with it show on their buttons, tabs and rows, along with the plain keys. Hold `Cmd` for the ones that go with `Cmd`. Add `Shift` to see only the keys that use both. `?` lists them all.

| | |
|---|---|
| Select, Hand | `V`, `H` |
| New screen | `F` |
| Note, Text, Shape, Connector, Section, Image | `N`, `T`, `R`, `A`, `S`, `I` |
| The next shape, the next kind of connector | `R` again, `A` again |
| Preview, and back to editing | `P`, `Escape` |
| Copy a screen's code, download it | `Option X`, `Option Shift X` |
| Pan | Scroll, or hold `Space` and drag |
| Zoom | Pinch, or `Cmd` and scroll. `Cmd +`, `Cmd -` |
| Zoom to fit, zoom to selection | `Shift 1`, `Shift 2` |
| Zoom to 50%, 100%, 200% | `Shift 3`, `Cmd 0`, `Shift 4` |
| Switch the theme | `Option M` |
| Undo, redo | `Cmd Z`, `Shift Cmd Z` |
| Copy, cut, paste, duplicate | `Cmd C`, `Cmd X`, `Cmd V`, `Cmd D` |
| Select all, delete | `Cmd A`, `Delete` |
| Delete a section and keep what is in it | `Cmd Delete` |
| Keep a dragged thing in the section it was in | Hold `Space` as you let go |
| Type in the selected note or text, or choose a file for the selected empty picture | `Enter`, or double click |
| Go into what is selected, one layer at a time, and on into the parts a component draws | `Enter`, or double click |
| Go out to what holds it | `Shift Enter`, `Escape` |
| The next one beside it, the one before | `Tab`, `Shift Tab` |
| Pick the deepest thing under the pointer | `Cmd` click |
| Type a component's words where they are | Double click the words |
| Rename what is selected, on its row in Layers | `Option Enter` |
| Go to the selection's bar, go to its properties | `Option Y`, `Option E`. `Tab` goes on, `Escape` comes back |
| Open the details of the selected component, or of the selected part's component | `Option O` |
| Nudge, or move a component along its row or column | Arrow keys, with `Shift` for 10 |
| Wrap the selection in a row or column, unwrap one | `Shift A`, `Option Shift A` |
| Group the selection, ungroup | `Cmd G`, `Shift Cmd G` |
| Lock the selection, hide it, and the same key to undo either | `Shift Cmd L`, `Shift Cmd H` |
| Drag straight, drag without snapping | Hold `Shift`, hold `Cmd` |
| Leave a dragged component on the board, over a screen or a row or column | Hold `Cmd` as you let go |
| Give up a drag | `Escape` |
| Align left, right, top, bottom | `Option A`, `Option D`, `Option W`, `Option S` |
| Align centers, middles | `Option H`, `Option V` |
| Space evenly across, down | `Option Shift H`, `Option Shift V` |
| Bring to front, send to back | `]`, `[` |
| Bring forward, send backward | `Option ]`, `Option [` |
| Open the menu for what is selected, or for the row or tile the keyboard is on | `Shift F10`, or the Menu key |
| Go to a board by its place in the list, or to the last one | `Option 1` to `Option 8`, `Option 9` |
| The board before, the board after | `Option Up`, `Option Down` |
| New board | `Option B` |
| Rename, duplicate, delete the open board | `Option Shift Enter`, `Option Shift B`, `Option Shift Delete` |
| Move the open board up, down | `Option Shift Up`, `Option Shift Down` |
| Components, Layers, Tokens | `Option C`, `Option L`, `Option K` |
| Find a component | `/` |
| On a component's tile: its details, add it to the board | `Enter`, `Shift Enter` |
| Fold a section of a panel, by its number down the panels | `Option Shift 1` to `Option Shift 9` |
| Fold the selected layer | `Option Shift L` |
| Collapse layers: fold all but the way to the selection | `Option L`, with Layers open |
| In Layers: select a run of rows, add or remove one | `Shift` click, `Cmd` click |
| In Layers: zoom to an item, rename it | Double click its icon, its name |
| Save the tokens, revert them | `Cmd S`, `Option Z` |
| Hide everything but the board, and show it again | `Cmd \` |
| Show or hide the left panel, the properties of the selection | `Shift Cmd \`, `Option \` |
| Show all the shortcuts | `?` |

On Windows and Linux, `Ctrl` stands in for `Cmd` and `Alt` for `Option`.

## What it does not do

Matter stays small on purpose.

- It does not change your code. The one exception is the one you ask for: Save for the design tokens writes the values you changed into the token stylesheets your config names. An exported screen is copied or downloaded, never written into the project.
- The board is the source and the code comes from it. A change to the exported file does not come back to the board.
- No accounts, no cloud, no multiplayer. It is one person on one machine.
- No app to install. It is a local server and a browser tab.
- Components need a Vite project with React. Notes, pictures and screens work in any folder.

How it is built, and why, is in [SPEC.md](SPEC.md).

## Working on Matter

```sh
pnpm install   # also builds dist/
pnpm check     # types, lint and tests
pnpm sample    # build, then open the sample app
```

## License

[AGPL-3.0](LICENSE).

# Matter: how it is built

This is the design of Matter and the reasons behind it. For how to use it, read the [README](README.md).

## What it is

A canvas that runs on your machine against one project. Boards hold notes, text, pictures, sections, screen frames and arrows, and the project's own UI components, live. Boards are plain JSON files inside the project.

## What it is not

An earlier, much larger Matter tried to be a design tool that edits code, with multiplayer and a desktop app. This one drops all of that on purpose.

- It never writes to your source code.
- One person, one machine. No accounts, no server to host, no multiplayer.
- No desktop app. A local server and a browser tab.
- No design-tool features: no vector drawing, no layers panel, no export.

When a feature would break one of these, the answer is no.

## The parts

```
bin/matter.js        the command
src/server/          starts the project's Vite with Matter's plugin
src/client/          Matter's own interface (its own copy of React)
src/runtime/         draws the project's components (the project's React)
src/shared/          the board format, geometry, definitions, the bridge types
examples/sample-app  a small app to try it on
```

The build makes four files: `dist/cli.js` and `dist/index.js` for Node, `dist/client/matter.js` for Matter's interface with its CSS inside, and `dist/runtime.js` for the runtime.

## The server

`matter [folder]` loads **the project's own Vite**, found from the project's folder, and calls `createServer` with the project's config plus one plugin. If the project has no Vite, Matter's bundled copy is used. It listens on `127.0.0.1` only, port 5300 by default, with its own cache folder so it never disturbs the project's dev server.

Using the project's Vite and config is what makes components look right: the same CSS pipeline, Tailwind, fonts, path aliases and plugins as the app itself. Matter adds nothing to the project's dependencies.

The plugin:

- serves Matter's page at `/`, passed through Vite so the Vite client and React's refresh preamble are in place;
- serves Matter's built interface at `/__matter/client/` and the board pictures at `/__matter/assets/`;
- provides two virtual modules: `/@matter/runtime.js`, and `/@matter/entry.js`, which imports the project's `setup` modules, then its definitions, and hands them to the runtime;
- answers a small API under `/__matter/api/`;
- watches the board folder and the config file.

### The API

| | |
|---|---|
| `GET info` | The project's name and whether it has components. |
| `GET events` | A stream of changes: a board's new text, the list of boards, or "reload". |
| `GET boards`, `POST boards` | List boards. Make one. |
| `GET`, `PUT`, `PATCH`, `DELETE boards/:id` | Read, save, rename, delete. Delete moves the file to `matter/.trash/`. |
| `POST assets?name=` | Save a picture. The same picture saved twice is kept once. |

Writes are refused unless they come from Matter's own page, so another site open in the same browser cannot change your boards.

### Files are the truth

A board is saved by writing a temporary file and renaming it over the old one. The watcher compares what it finds on disk with the text Matter last wrote: its own saves are ignored, anything else is sent to every open page. That is how a hand edit or an agent's edit shows up live.

Board files are kept out of Vite's hot update, so saving a board does not make Tailwind or anything else rebuild.

## One page, two Reacts

Matter's interface and the project's components are on the same page, kept apart by a shadow root.

```
<body>                               the project's CSS applies here
  <matter-root>
    #shadow-root                     Matter's CSS applies here
      the canvas, panels, toolbar
        <slot name="c1">             a hole in the canvas for one instance
    <div slot="c1">                  the project's React draws the component here
```

Matter's interface is drawn inside the shadow root by Matter's own bundled React. Each component instance is an ordinary element in the page, a child of `<matter-root>`, drawn by the **project's** React, and shown inside the canvas through a named slot.

### Why this and not an iframe per component

- **One copy of the project.** Every instance shares one module graph and one React, so fifty instances cost little more than one. An iframe per instance loads the app fifty times.
- **One tree for input.** Wheel, pinch, drag and keys all pass through a single document, so panning and zooming work with the pointer over a component, and a component in use gets a click as it would in the app.
- **Hot updates for free.** The project's own Vite updates the modules in place. Matter does nothing special.
- **Styles are kept apart both ways** by the shadow boundary. The project's selectors cannot match inside the shadow root, and Matter's cannot match outside it.

Two things do cross a shadow boundary: inherited properties (font, color, line height) and custom properties. So:

- every root of Matter's interface resets with `all: initial`;
- all of Matter's custom properties start with `--m-`, and its sizes are in pixels, never `rem`;
- the elements between the canvas and a slot set no inherited property, so a component inherits from the page's `<body>` exactly as it does in the app.

### What it costs

- **It is not a sandbox.** The project's code runs in the page.
- **A frame is not a real viewport.** Media queries answer for the window.
- **Top-layer things** (portaled menus, dialogs) are placed correctly but not scaled by the board's zoom.

An iframe per frame would fix the second point. It is left for later, as an option on a frame, because it brings back the cost above.

### The bridge

The two sides share no code at run time. The runtime puts one object on `window`:

```ts
interface MatterRuntime {
  snapshot(): { status; definitions; error? };
  subscribe(listener): () => void;
  mount(element, props, callbacks): { update(props); unmount() };
}
```

The interface asks it to mount a definition into a slotted element and to update it when a control changes. The runtime reports back the instance's status and any value the component set itself. Each instance has its own React root and its own error boundary, so one broken component shows its error in place and nothing else stops.

### Pointer events

React handlers in Matter's interface never see an event whose target is in the project's part of the page. So the canvas uses plain DOM listeners and reads `event.composedPath()` to find which item was hit.

A component answers the pointer and the keyboard only while it is in use. The rest of the time the element it is drawn into is `inert`: a press falls through to the item behind it, so it is selected and dragged like a note, nothing in it reacts to the pointer, and Tab passes it by. There is no guessing whether a press is a click or the start of a drag.

A component is in use in two cases. Under **Interact** every component is open, a press anywhere else pans, and nothing can be selected. The toolbar shows it as one half of an Edit and Interact switch; the store keeps it as one more tool, so every other tool is Edit. In Edit, a double click or Enter opens one component, and Escape or a press elsewhere shuts it again. While components are in use, the keys that change the board are off, so a Delete meant for a text box cannot remove an item. A key pressed inside a component belongs to the component.

Nothing on the canvas can be selected as text, except in a text box.

### Component tiles

A tile in the Components panel shows the component itself: one more instance, drawn the same way, always `inert`, and shrunk with a transform to fit the tile. A panel resets every inherited property for Matter's own controls, so a tile reads the text styles a child of `<body>` would inherit and sets them again on the element around the slot (`app/page-style.ts`). A tile is drawn once it scrolls near, so a long list does not start every component at once. A component whose definition gives a width over 200 px gets a full row; that is known before anything is drawn, so no tile changes size as it loads. One too large to read when shrunk to fit is shown larger, cut off from its top left.

## The canvas

Items are absolutely placed inside one element that is moved and scaled by a CSS transform. Items that size themselves (text, pictures without a size, components) report their size through a `ResizeObserver`, and selection, arrows and zoom-to-fit use those sizes.

State is a small store read with `useSyncExternalStore`. Undo keeps whole lists of items: a board is small, and whole snapshots are simple and always right. Typing and nudging merge into one step; a drag is one step.

A section or a frame carries what lies wholly inside it. That is worked out from geometry when a drag starts, so there is no hierarchy to keep in sync, in the file or in memory.

The dots behind the board are painted on a `<canvas>`. They sit on world coordinates at a spacing that is always a power of two, and a finer level fades in as there is room for it, so they keep their size on screen and never crowd or vanish at any zoom (`canvas/dot-grid.ts`).

A drag or a resize snaps to what is on screen (`shared/snapping.ts`). The moving box, or the box around everything moving, lines its edges and center up with the edges and centers of the other items when they come within 6 px, and a guide is drawn through all of them. Where nothing lines up, a box snaps to the spot that leaves equal gaps between its neighbors, and the gaps are marked. Each axis is decided on its own. A resize that keeps its shape does not snap.

An arrow's end is either attached to an item or left at a point. Attached, it is drawn to the edge of the item and has no position of its own, so it cannot go stale.

## The board format

See [docs/board-format.md](docs/board-format.md). The choices behind it:

- **One flat list** with absolute positions. Easy to write by hand or by script, nothing to keep consistent.
- **One item per line**, keys in a fixed order, so diffs are small and merges are sane.
- **Ids are stable** and only attached arrow ends refer to them.
- **Forgiving to read, strict to write.** Matter fills in what a hand-written file leaves out and writes it back complete.

## Component definitions

See [docs/components.md](docs/components.md). A definition is a plain object, so a project does not import anything from Matter to write one, and a project that already has a gallery of examples in a similar shape can be read as it is.

## Matter's interface

Light, quiet, built from a small set of its own components (`src/client/ui`): buttons, fields, a menu, a select, a switch, panels and rows. Every control on screen is one of these. Styling is plain CSS in one file, with tokens as custom properties.

## Later, maybe

- Publish to npm, so `npx matter-canvas` is the one command.
- A real viewport for a frame, as an option.
- A dark theme.
- Frameworks other than React. The runtime is the only part that knows React.

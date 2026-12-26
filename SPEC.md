# Matter: how it is built

This is the design of Matter and the reasons behind it. For how to use it, read the [README](README.md).

## What it is

A canvas that runs on your machine against one project. Boards hold notes, text, shapes, pictures, sections, screens and connectors, and the project's own UI components, live. A screen can be a page, built by putting those components inside one another the way the code would. Boards are plain JSON files inside the project.

## What it is not

An earlier, much larger Matter tried to be a design tool that edits code, with multiplayer and a desktop app. This one drops all of that on purpose.

- It never writes to your source code, with one exception: Save for the design tokens writes changed values into the token stylesheets the config names.
- One person, one machine. No accounts, no server to host, no multiplayer.
- No desktop app. A local server and a browser tab.
- No layout or styling of its own on a page. A page is the project's components and their props and nothing else: no pixel gaps, paddings or sizes that only Matter knows. What cannot be written with the project's components cannot be on a page.
- No design-tool features: no vector drawing, no export. The Layers list is there to find, name and arrange what is on a board, to lock it and to hide it, and nothing more.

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

`dist/` is not in the repository. The build runs as the package's `prepare` script, so `pnpm install` in a clone makes it, and so does installing Matter into a project from a git address: the package manager installs Matter's own build tools in a temporary folder, runs the build, and keeps only the files the package lists.

## The server

`matter [folder]` loads **the project's own Vite**, found from the project's folder, and calls `createServer` with the project's config plus one plugin. If the project has no Vite, Matter's bundled copy is used. It listens on `127.0.0.1` only, port 5300 by default, with its own cache folder so it never disturbs the project's dev server.

Using the project's Vite and config is what makes components look right: the same CSS pipeline, Tailwind, fonts, path aliases and plugins as the app itself. Matter adds nothing to the project's dependencies.

The plugin:

- serves Matter's page at `/`, passed through Vite so the Vite client and React's refresh preamble are in place;
- serves Matter's built interface at `/__matter/client/` and the board pictures at `/__matter/assets/`;
- serves the page a screen is run in under Preview at `/__matter/screen`, passed through Vite the same way;
- provides two virtual modules: `/@matter/runtime.js`, and `/@matter/entry.js`, which imports the project's `setup` modules, then its definitions, and hands them to the runtime;
- answers a small API under `/__matter/api/`;
- watches the board folder, the config file and the token stylesheets.

### The API

| | |
|---|---|
| `GET info` | The project's name, whether it has components, its themes and its token stylesheets. |
| `GET events` | A stream of changes: a board's new text, the list of boards, "tokens" when a token stylesheet changed, or "reload". |
| `GET boards`, `POST boards` | List boards, in their order. Make one (`name`), copy one (`from`), or bring one back from the trash (`trashed`, `at`). |
| `PUT boards` | Put the boards in an `order`. The answer is the list as it now is. |
| `GET`, `PUT`, `PATCH`, `DELETE boards/:id` | Read, save, rename, delete. Delete moves the file to `matter/.trash/` and answers with the name it has there (`trashed`) and the place it had in the list (`at`). |
| `POST assets?name=` | Save a picture. The same picture saved twice is kept once. |
| `GET tokens` | The text of each token stylesheet the config names. |
| `PUT tokens` | Write changed values into one of those stylesheets, each in the place of the old one. |
| `GET sources` | The project's modules that the definitions reach, each with the address the page has it under and what an import of it says. For the export. |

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
- **On the board a screen is not a real viewport.** Media queries answer for the window.
- **On the board, what a component puts over the page is put over the window.** A menu on `<body>`, a dialog or a popover in the browser's top layer, a toast at the bottom of the window and anything `100vw` wide come out where they belong in the window: on top of Matter, and not scaled by the board's zoom.

On the board a click selects and opens nothing, so the last point is seldom met there. It is met at once when a screen is used, so in Preview a screen is run in a document of its own (see "A screen in a document of its own" below), where all three of the window's answers are the screen's. A component put straight on the board, outside any screen, is still used in the page.

### The bridge

The two sides share no code at run time. The runtime puts one object on `window`:

```ts
interface MatterRuntime {
  snapshot(): { status; definitions; error? };
  subscribe(listener): () => void;
  mount(element, props, callbacks): { update(props); unmount() };
}
```

The interface asks it to mount a definition into a slotted element and to update it when a control or the theme changes. The runtime reports back the instance's status and any value the component set itself. Each instance has its own React root and its own error boundary, so one broken component shows its error in place and nothing else stops.

### Pointer events

React handlers in Matter's interface never see an event whose target is in the project's part of the page. So the canvas uses plain DOM listeners and reads `event.composedPath()` to find which item was hit.

A component answers the pointer and the keyboard only while it is in use. The rest of the time the element it is drawn into is `inert`: a press falls through to the item behind it, so it is selected and dragged like a note, nothing in it reacts to the pointer, and Tab passes it by. There is no guessing whether a press is a click or the start of a drag.

A component is in use in **Preview**: every component that is shown is open, a press anywhere else pans, and nothing can be selected. The store keeps it as one more tool (`interact`), with `preview` beside it saying which screen is shown and what to put back after, so every other tool is editing. While editing nothing opens a component for use: a double click or Enter goes in to look at the parts it draws (see "Looking inside a component"), or types its words. While components are in use, the keys that change the board are off, so a Delete meant for a text box cannot remove an item. A key pressed inside a component belongs to the component.

Preview is a run of the board, and a run never changes the file. A live component that writes a control back (a switch flipped, a tab picked) goes through `writeBack` in `app/play.ts`: while editing that is a change to the board, with its undo step, and in Preview the value goes to `played` in the store, which is memory only. The canvas draws the items with `played` laid over them (`withPlayed`), so the run looks as it would in the app. Leaving Preview, or opening another board, empties `played` and counts up `runs` for each item that was pressed during the run, which is part of the item's key, so those are drawn afresh and state the component kept for itself (the words in a field) goes too. Nothing is saved, and there is no undo step to find.

**One screen alone.** Preview shows one screen (`app/preview.ts`): the one whose own Preview button was pressed (`ScreenPlay` in `canvas/items.tsx`, beside the screen's name), or for the toolbar's button and `P` the one that is selected, or that holds what is, or else the one nearest the middle of the view (`screenToPreview`). The view moves to fit it in the room above the bars, never past 100% (`previewCamera`), over 200 ms, or at once for someone who asked for less motion. The overlay draws no line, tag or grip, and nothing stays pointed at, since the pointer goes into the screen's own page and the board would never hear it leave. Nothing is unmounted for it: the side panels, the dots, the names, the connectors and every other item are made unseen and take no press (`data-preview` on the canvas and on the panels' layer), so coming back costs nothing and nothing blinks. The tools give way to a bar with the screen's name and Back to editing. Whatever ends the run (that button, Escape, another tool, another board) goes through `set` in the store, which puts the view, the selection and the part back as they were when it started, leaving out what is gone. A board with no screens has none to show, so the whole board is run where it is (`preview.screen` is `null`).

**A screen in a document of its own.** In Preview, the screen that is shown, when it is a page, gets an `<iframe>` over its place on the board (`ScreenFrame` in `canvas/Screen.tsx`), as large as its device and scaled with the world like any other item. Its page is `/__matter/screen`: an empty root element, Vite's client and React's refresh preamble, and `/@matter/entry.js`, so it loads the project's modules itself and has a runtime and a React of its own. Matter reaches in (the frame is same origin), waits for that runtime, and has it draw the screen's tree into the root with `mountTree`, the same call and the same props as the copy on the board. In there the window is the screen: `<body>`, the top layer, `position: fixed`, `100vw` and media queries all answer for the device, so a menu, a select, a tooltip, a toast, a dialog and a full-window shade stay inside the screen at any zoom. The project's components are not changed, and a React portal from the board's page would not do this, since the top layer and the viewport belong to a document.

What the frame needs from the board is passed in, and what the board needs is passed out. In: the screen's theme class goes on the frame's `<html>`, so what a component puts on `<body>` wears it; token values changed and not saved are a stylesheet kept in step by `watchTokenCss`; a change on the board or to `played` is an `update`. Hot updates need nothing, since the frame has Vite's client. Out: a control written back goes to `writeBack`, so a run still never touches the file. The wheel pans and zooms the board as it does over anything else, unless something in the screen scrolls that way (a screen taller than its device scrolls). A key the screen has no use for is given to the board's shortcuts; one typed into a field is the field's. Links are read from the same marks and stopped on the way down by the same `takeLinked`. One Escape goes back to editing, with the keyboard in a field or on a button as much as anywhere, since nothing typed in Preview is kept. Only an Escape the screen used itself stays, and whether it did is seen, not guessed (`watchEscape` in `app/escape.ts`): the browser had a dialog or a popover open, the screen called `preventDefault`, the page changed as the key went through, or the words in the field with the keyboard changed, as a search field's do. Components on the board itself are watched the same way.

A screen has its frame from when it is first shown until Preview is left, so what was done in it is kept when a link leads to another screen and back. The copy on the board stays where it is, inert, and is made unseen (`visibility: hidden`) once the frame has painted, so nothing blinks; leaving Preview removes the frame and shows the copy, which was never touched. A frame that has not painted in ten seconds is given up on, and the copy on the board is used as it was before there were frames. The cost is the one named above, paid only while a screen is used: each screen shown in a run evaluates the project's modules once more.

A component may carry a `link`: the id of a frame on the board. The right panel offers the frames, leaving out the one the component is in, once there is one to offer. In Preview a link wins: clicking through a prototype must never change the design. The canvas listens for a press on its way down (the capture phase of `pointerdown`, `mousedown`, `pointerup`, `mouseup`, `click`, `dblclick`, `focusin` and `focusout`), reads which held component it is on from the mark on what it drew (`data-matter-item`), and when that component is linked, or the nearest thing it is in is (`linkFor`), stops the event there, before the project's React hears it. So the component's own handlers do not run, it takes no focus, and nothing is written to the board. On the click, `followLink` makes that screen the one Preview shows, and the view is fitted to it. A component with no link keeps the pointer and the keyboard as before. The runtime marks what it draws for a linked component (`data-matter-link`), Matter marks its own element in the page while Preview is on (`data-matter-play`), and one layered rule gives the two together a pointer cursor, which a cursor of the project's own still beats. A frame that is removed takes the links to it along, and a copy of a linked component made with its frame goes to the copy.

A double click on a component's own words does not open it. When a text control of that component holds exactly those words (`textControl` in `shared/definitions.ts`), they are typed where they are drawn. A component on a board is inert, so the browser will not say what is under the pointer: `canvas/words.ts` finds the run of text by where it is drawn, and the nearest mark around it says which held component drew it. The store keeps the control and the point as `wording`, beside `editing`, and any change to `editing` ends it. The component stays shut and goes on drawing its words. `canvas/WordEditor.tsx` lays a text box of Matter's over them in the world layer, set in the words' own type (read from the browser) and with no ink, so the only things it adds are the caret and the selection. Each keystroke is written to the control under the same undo key as the right panel's field, the project's React draws again, and the box is put back on the words, which it finds again by what they now read. One line is as wide as its words; words that run over lines keep the width they run to, which breaks them in the same places. Enter or a press elsewhere is done, Escape puts back what was there, and Shift and Enter adds a line only where the component's `white-space` would keep one.

Nothing on the canvas can be selected as text, except in a text box.

### Component tiles

A tile in the Components tab shows the component itself: one more instance, drawn the same way, always `inert`, and shrunk with a transform to fit the tile. A panel resets every inherited property for Matter's own controls, so a tile reads the text styles a child of `<body>` would inherit and sets them again on the element around the slot (`app/page-style.ts`). A tile is drawn once it scrolls near, so a long list does not start every component at once. A component whose definition gives a width over 200 px gets a full row; that is known before anything is drawn, so no tile changes size as it loads. One too large to read when shrunk to fit is shown larger, cut off from its top left.

### Component details

A click on a tile opens that component's details in a panel beside the left panel, over the board (`panels/Details.tsx`). It is as tall as what it holds and ends above the toolbar. It keeps its place whether the panels beside it are open or rolled up. They are not another place to be: the canvas stays mounted under them, so closing them leaves the selection and everything else on the board as it was. They are made from the definitions the runtime already holds, so they have no file and no API of their own, and they change when the definitions do. Which component is open is one field in the store and one part of the address (`?component=button`, kept beside `?board=`). Opening one pushes a history entry, so the browser's Back button goes from one component to the last and back to the board alone (`app/details.ts`).

Under open details the board is looked at, not changed. The shade around them takes no press, and a sheet inside the canvas keeps every press from the items, as it does for the tools that never touch one. The wheel and a pinch pan and zoom as always. A press is a gesture of its own (`look` in `canvas/gestures.ts`): once it has moved a few pixels it drags the view, as a drag does in Preview, and one that goes nowhere closes the details and is spent, so nothing under it is selected. The second press of a double press is spent too. The keys that move the view still work (zoom, fit, `H` and `V`, and Space while the pointer is over the board, which the canvas keeps track of), and the keys that change the board are off. A tool that draws or uses the board closes the details. The selection's panel is under the shade and takes no press either. The left panel, the Tokens tab and the toolbar are above it and work.

Every example in the details is one more instance: an element in the page with a slot of its own, drawn by the runtime through the project's wrapper. None is `inert`: there is nothing to arrange, so each takes the pointer and the keyboard as it would in the app. An example is as wide as its definition asks, or as wide as it is found to be when the definition asks for nothing, and never wider than its place.

How many columns a state takes goes by how wide it starts and how wide the columns are. One whose definition names no width is measured once it has drawn. Where each example goes depends on those sizes, so the details are shown once their examples have drawn, and nothing moves after that.

A definition's props are a name and a line of text each. `app/props.ts` reads the type, the default and the description out of the line, and cuts the type into pieces by kind, which the details show in a code font (`--m-font-mono`, the system's own) with a color for each kind (`--m-code-*`). `phrases()` says where a type may go on to another line, so a value stays with its `|`. It shows what was written and checks nothing.

Details have a theme of their own. It follows the board's until one is picked there, and the pick is kept in the browser, so looking at a component in another theme never writes to a board file. The tiles and the board keep the board's theme throughout.

### Placing

A component is picked up by dragging its tile, or a picture in its details: the live component from the top of the details, or a state. One field in the store, `placing`, names the component, its state or control values, and where the pointer is (`app/place.ts`). While it is set, one more instance is drawn with its middle under the pointer, at the size it will have on the board and at the board's zoom (`canvas/Placing.tsx`). It is found the same way a board item's size is, so what goes down is what was shown. It is drawn over the board and under Matter's panels, where a press would not put it down. Letting go over the canvas puts it down as a new item, selected, with its middle where the pointer was. Escape, a tool, opening a board or opening details gives it up, and Enter puts it down where it is.

The drag starts when the pointer has moved a few pixels, and the component is drawn over the panels too, since the drag starts on one. Let go anywhere but the canvas, it is given up. A tile's picture is never in use, so its button hears the drag. A picture in the details is the component running, drawn by the project and shown through a slot, so its presses never reach Matter's React: plain listeners on the picture hear them (`panels/pick-up.ts`). A press that goes nowhere stays the component's. One that travels picks it up, unless it began where words are typed, on a slider or on something the project made draggable, or the component took the press for itself (it prevented the default, or captured the pointer). Enter on a focused picture picks it up without a pointer: it starts in the middle of the window, a press or Enter puts it down, and the button is not held.

Open details are not closed by a pick-up. While `placing` is set they are hidden and inert, with everything in them kept, so the whole board is there to drop on. Put down, the component closes them, so it is seen where it landed. Given up, it brings them back as they were, controls and scroll included.

### A component's box

The element a component is drawn into is a grid of one cell, as large as the item's box on the board. The runtime puts the component in a flex box that fills the cell and centers its content, and the project's wrapper goes around that. So a component that fills its container follows the box, one with its own size sits in the middle, and whatever a wrapper draws covers the whole box. A live component whose definition names a width or a height is laid out across that side: the runtime marks its box with the sides (`data-matter-fill`, from `filledSides` in `shared/definitions.ts`), and a rule gives the outermost element `flex-grow: 1` or `align-self: stretch`. The rule is in a cascade layer of Matter's own, put first in the page, so whatever the project says about that element wins. This is why `render` can return the component alone: a header that fills its column in the app fills its box here with nothing around it, and the same `render` is what a page holds and exports. Resizing only ever changes the box, so the component reflows and is never scaled.

The wrapper is told where each instance is drawn (`where`: `board`, `details` or `tile`; the component being placed is `board`). It is for providers. It should draw nothing: a component is bare everywhere, and what is behind it in a tile or an example is Matter's to paint. That is the page's background in the theme shown, or the definition's `background` when it names one: any CSS `background`, which `usePaint` in `app/page-theme.ts` works out on an element that wears the theme's class, so a custom property means what it means around the component. The whole tile and the whole example are painted with it, so there is never a box inside a box.

On a board the box starts as the component itself wherever it has a size of its own, and the size a definition asks for is only room offered. A component that takes whatever room it is given has no size of its own: nothing on a board gives it room, and it would collapse. Matter tells the two apart by looking at the drawn component once (`fillsBox` in `app/sizing.ts`): each side is given the room the definition asks for and then some more, and the side counts as taken when the component is larger for it. A side it takes starts at the size asked for, or 480 wide when no width is asked for; a side it does not is left out of the item, so the box fits the component. What is found is remembered for each component and state, so the next one starts at the right size at once, and a size it is given is written to the board file. A size already in a file is never changed. A component with no size at all draws without changing size, so what it draws is watched for as well as its size.

A component that asks for no width is looked at the same way in its tile and its details (`fillsWidth`), where one that asks for a size is shown at that size.

### Pages, and components inside components

A screen in code is components inside components, laid out by the project's own layout components. A board builds one the same way, so that everything on a page can be said in the project's code.

**In the file** a component may name a `parent`: a frame that is a page (`"page": true`), or a component whose definition lists `slots`. It then has no position or size, and its place among the others is its order in the file (`shared/board.ts`, `shared/tree.ts`). This is the one hierarchy a board has, and it is explicit because nothing else could say it: where a held component is drawn is decided by the project's CSS, not by Matter.

**A definition** lists the places that take components in `slots`, and its `render` is handed what was put in each (`shared/definitions.ts`). Matter knows nothing more about layout. Direction, gap, padding and how a child grows are the layout component's own controls, so the choices on a board are the ones the code has.

**Drawing.** Everything a board item holds is drawn with it as one React tree by the project's React (`Held` in `runtime/runtime.ts`), so context, layout and events work as they do in the app. Matter puts no element around a held component: one more child in the project's markup would be matched by rules that pick children out (`> * + *`, `:first-child`, `:has(> button)`), and a page would not be laid out as the same code is in the app. Instead the runtime marks each held component's own outermost elements with the item's id (`data-matter-item`), after every commit and whenever a `MutationObserver` sees the place change. Which component drew an element is read from the fiber React keeps on every node it draws, going up to the nearest `Held` before the next element. An element two components share (one that draws no element of its own, around one that does) carries both ids, outermost first. That key is not a public part of React, so when it cannot be read the runtime falls back to an element of its own around each one (`display: contents`, `data-matter-wrap`), and only then do rules that pick children out see it. A component that draws only bare words has no element to mark, so it has no place on a page until it draws one. A page is one more root (`mountTree`): its components in order, with the wrapper drawn once around all of them and given no definition.

**Where things are.** Matter reads where each held component ended up from those elements (`canvas/held.ts`): the box around what each one drew, relative to the item on the board that holds them, in board pixels, and whether its holder lays out across or down, from the computed style. A `ResizeObserver` and a `MutationObserver` keep that current. Selection outlines, the pointer and drops all work from these boxes (`app/nesting.ts`), so nothing about hit testing depends on the project's markup.

**Picking and moving.** A press picks by layer, as in Figma (`shared/pick.ts`, which has no DOM in it and is tested on its own). The path under the pointer is every held component from the outermost in. With nothing selected on that path a click picks the outermost; once something inside is selected, a click picks at that depth, so the things beside the selection are one click away; a click inside the selection keeps it. A page's only child, when it holds components, is the page's body: it is skipped, so a click picks the column and not the stack that fills the screen, and the page's own background picks the page. When that body is the project's layout component, live, it is the screen's own layout (`layoutBodyOf`) and is never picked at all: its settings are the screen's, a double click on its empty room stays on the screen, a Command click there picks the screen (`pickIn` in `canvas/gestures.ts`), and Escape and Shift and Enter pass over it on the way out (`stepOutSelection`). A double click goes one layer in (`drillPick`), and types the words when it reaches them. Past the innermost item it goes on into the parts that component draws (see "Looking inside a component"). Escape goes out a layer (`stepOut`), Enter goes into the first child, Shift and Enter out, and Tab and Shift and Tab go to the one beside. With Command held (Control elsewhere) a click picks the deepest thing. The hover outline is worked out by the same function, so it always shows what a click would pick. A press inside something already selected acts on that, so a stack is dragged by its children. Dragging a held component changes nothing until it is let go: an outline marks what would take it, with its name on a tag (`takerName` in `canvas/overlay.tsx`), and a line marks where among its neighbors (`dropAt` in `shared/tree.ts`); the thing being dragged steps 12 px aside and goes fainter while something would take it, so the line is in the clear, or a box marks where it would land on the board. A component from the board, from a tile or from Place goes in the same way. Command or Control leaves it on the board.

**Auto layout.** Matter still lays nothing out. A config may name the project's layout component (`layout`), and `shared/layout.ts` finds which of that definition's controls mean direction, gap, padding, align, justify, grow and fill: by the names the config gives, else by a short list of exact names, never by a guess. A container on a board is that component, and the Layout section of the right panel (`panels/RightPanel.tsx`, `ui/align-grid.tsx`) writes its `values` and nothing else, so a board with containers has nothing in it that a board without them could not have, and the export needs to know nothing about any of this. What a control offers is what the definition says it allows. A select with a value Matter has no word for stays under Style as well. Hug or Fill is one toggle of the component's: the one that takes the room left when a container holds it, the one that fills when a page does (`app/layout.ts`). In such a project the Screen button makes a page with a container that fills it, in one change, and that container's Layout is shown in the screen's own panel (`ScreenProperties`). With no layout component it makes a plain frame. A container to build with comes from the Row and Column tiles, and rides the pointer like any component being placed. A frame from an older board that has no layout shows Layout: Add in its panel (`addLayout`), which lays out what is in it in one change. Wrapping and unwrapping are changes to the flat list (`wrapIn`, `unwrap` in `shared/tree.ts`), each one undo step. A drop within 8 px of the end of a container that sits in another goes beside it, not into it, so two containers with no room between them can still be told apart.

**Empty.** A layout component with nothing in it draws nothing, so there would be nowhere to drop the first thing. The runtime marks an empty one on a board and a style of Matter's gives the empty element a little room and a dashed line. It is the only thing Matter styles inside the project's page, it is on boards only, and an export never has it. The one that fills a screen is not marked: an empty screen is just the screen.

### Looking inside a component

A component on a board is locked, and what it draws out of the project's other components can still be picked and read. Those are its **parts**. Nothing about them is written to the board, and a project does nothing to get them.

**Reading them.** React keeps a tree of what it drew (fibers), and the root of each tree hangs off the element it was drawn into. `runtime.parts(place, held)` walks the tree under a component (`partsUnder` in `runtime/parts.ts`, which has no DOM in it and is tested with made-up fibers) and returns a tree of `Part`s: the definition's id, the React key, what it says, the values it was given, and the box around what it drew, cut to whatever scrolls it out of sight. A fiber is a part when its component is one a definition shows, unless that definition says `part: false` (a scroll area, a tooltip). Any other fiber is passed over and what is under it moves up a level. What a part says comes from its values first (`saidBy`: name, title, label, other words, then text children) and only then from what it drew. A board item put into the component (`Held`) is not gone into: it is an item, not a part.

**Which component is which.** A definition holds a function that returns elements, not a component, so the runtime learns each definition's component (`learn`): the first of the project's components in what `render` and each state returns, looking past host elements and providers with one child. It learns from the states when definitions load, from `render` whenever a live component draws, and once from a root that is never shown, which calls every `render` with its controls as they start, so a component that is on no board yet is still known. A fiber is matched by its `type` or `elementType`, never first by name, since two files may both have a `Row`. A name is the fallback only when one known component has it, which is what keeps parts through a hot update that makes a new function of the old name. Two definitions of one component go to the first, unless one is named after the component.

**Selecting one.** The selection is still the component: `selection` holds its id, and `part` beside it holds the trail to the part (each step an index, a definition and a React key). So everything that changes the board sees a component, and whatever sets `selection` without `part` clears it. `shared/parts.ts` has the rules, with no DOM: a click never goes into parts by itself and picks beside the selected part, a double click goes one level in toward the pointer, Command or Control picks the deepest, and Enter, Shift Enter, Escape and Tab step in, out and beside. The hover mark comes from the same function. Words one of the component's own text controls holds come first: a double click there types.

**Looking, not changing.** A part has a purple line (`data-look` on the outline), a lock on its name tag, and a dashed line around its component, with no handles, size, dots or edges. The keys and drags that change the board do nothing while `part` is set and say why in one toast (`partIsReadOnly`). The right panel lists the values as text. Layers lists the parts under each component, shut to start with (`partsOpen`, memory only), and cuts a run of more than six of one kind to five and a row for the rest (`partRows`). The details list each kind once under "Made of" (`madeOf`).

**When it changes.** `app/parts.ts` watches the page for what the project draws (a `MutationObserver` on Matter's element, which sees the project's elements and not Matter's own, in the shadow root) and reads the parts again at most once a frame, and only for what is shown. `settle` puts the trail back on the same parts by their React keys, so a list that only changes its order keeps its selection. When a level is gone the selection falls back to the nearest one left, most often the component, and Delete is ignored until the selection is next set by hand, so a key meant for the part cannot take the component. Under Interact nothing is read.

**What it costs.** The tree and the root's key (`__reactContainer$`) are React's own, not a public API. Every read is inside a `try`, so if a later React moves them a component has no parts and everything else works. The same goes when the runtime has already had to fall back to an element of its own around each held component (`wrapped`). Parts are an Edit thing: they are read from the copy on the board, not from a screen's frame.

### A page as code

The board is the source, and a page can be exported as a `.tsx` file that uses the same components. It is one way: nothing is read back from code, and Matter never writes the file into the project. It is copied or downloaded.

**What is written is what `render` returned.** The DOM no longer knows a Button from a div, so the export does not read it. Each held live component remembers the elements its definition's `render` returned last (`drawn` in `runtime/runtime.ts`), which are the project's own components with their props. `runtime/capture.ts` walks those: where it meets Matter's element for a held component it carries on into what that one drew, so the nesting on the board becomes the nesting in the file, and a slot handed over as a prop stays that prop. Fragments are flattened, words side by side are joined, and prop values are read as code can say them: literals, lists, plain objects, elements, components, and `() => {}` for a function. Because nothing is called again, a `render` that uses hooks is fine, and a value a control changed is the one in the file.

**Where a component comes from.** `GET sources` walks the client module graph from the definitions file, following only the project's own code and only what it imports outright (`server/sources.ts`). Each module comes with the address the page already has it under, so Matter's page imports them again for nothing and gets the very same exports. A component is then found by identity among them, nearest the definitions first, so it is imported from where the definitions import it. After a hot update the component in a drawn tree can be an older copy than the one now exported, so a name match is the fallback. A package Vite has bundled is one module and is imported by the package's name. For the project's own modules an import is an alias from `resolve.alias` when one covers the file, and otherwise a path from the config's `pages` folder, or from the project's folder.

**Writing it** is a pure function (`shared/page-code.ts`): imports, one component named after the frame, JSX broken at 100 columns. The file's first lines say what is not in it: handlers are empty, values are fixed, links, the theme and the frame's size are left out, and anything that could not be imported or written is named.

### Themes

A theme is a name and a class. Matter puts the class on the element each component is drawn into, so two themes can share a page. The theme of an item is its own if it is a frame or a section that names one, or that of the nearest themed frame or section it is in, or else the board's (`app/themes.ts`). It reads the same tree as the Layers list.

There is one theme button, in the bar at the bottom right (`panels/ThemeButton.tsx`). It sets the board's theme, and everything follows it: the board, the tiles, and a component's details while they are open. In a project with two themes it is a toggle: a press goes to the other theme, and the tooltip names it. With more than two it opens the list. It shows a sun or a moon by whether the page is dark in the theme that is showing, which is read from the page's own background color in that theme and not guessed from the theme's name. What a board file stores is the theme's name, as before.

A class on an element does not reach what the element inherits from above it. Text inherits its color from `<body>`, so Matter reads the `color` and `background` that `<body>` and `<html>` declare and, when they come from a custom property, works them out again inside each theme: a rule in the page's first cascade layer gives a themed element the page's text color in that theme, and a frame is filled with the page's background in its theme (`app/page-theme.ts`).

A toast or a menu that a component adds to `<body>` is outside every themed element. The board's theme class is put on each element directly under `<body>`, and never on `<html>` or `<body>`: a class there would reach every frame, and a frame in the theme with no class could not undo it.

### Tokens

The Tokens tab of the left panel (`panels/Tokens.tsx`) reads the stylesheets the config names with a small parser of its own (`shared/tokens.ts`). It finds every custom property and where its value sits in the text, the blocks around it, and the comment that heads its group. The same parser runs in the browser, to show the tokens, and on the server, to write. A token is its name with its values under it, one beside the other for two themes and one per line for more. A value that is the same everywhere takes the whole row.

An unsaved change is shown by a style element at the end of `<head>` that gives the new value in the same blocks as the old one, marked important. Nothing is written until Save. Saving reads the file again, finds each token by its place in the file (its column, its name, and which it is of several alike) and replaces only the characters of its value, from the end of the file back, so nothing else moves. A value that could end its declaration early is refused, on the page and again on the server. Only a `.css` file named in the config is ever written.

Colors are read by the browser, not by Matter: each value is set on a hidden element inside its theme and the computed color is read back, so `oklch()`, `color-mix()` and values that refer to other tokens all work. The picker's answer is written back in the format the file used (`shared/color.ts`).

## The canvas

Items are absolutely placed inside one element that is moved and scaled by a CSS transform. Items that size themselves (text, pictures without a size, components) report their size through a `ResizeObserver`, and selection, arrows and zoom-to-fit use those sizes.

State is a small store read with `useSyncExternalStore`. Undo keeps whole lists of items, and the board's theme with them: a board is small, and whole snapshots are simple and always right. Typing and nudging merge into one step; a drag is one step.

A thing says which section or frame it is in with `in`, as in Figma, where a layer's parent is kept and only a deliberate act changes it. `holdersOf` in `app/items.ts` is the one place that answers what holds what, and the list, the paint order, carrying, themes, copying, Preview and stepping all read it. A thing with no `in` is placed by where it lies, the smallest section or frame that wholly holds it, which is how a file from before this, or one written by a script, still reads. That rule only ever reads a file at rest: `change` in `app/board.ts` makes every loose thing say what it is in before the person's first edit (`settled`) and keeps it said through every edit after (`keptIn`), so nothing changes hands because it was nudged over an edge. Opening a board writes nothing. A connector attached at both ends is never stored: it is in the innermost section or frame both ends are in. The file keeps `in` only where it is needed (`forFile`): the id for a thing in a section or frame, and `null` for a thing in none whose top left corner is over one, the only kind a reader could take to be in it.

The acts that change it are few, and each is one function there: letting go of a drag (`dropAt`, by the pointer, into the front-most section or frame the thing fits in; a component let go out of a layout is not asked its size, which the layout had made), the arrow keys, a typed place and lining up (`afterMove`, only when a thing ends wholly out or wholly in), a section drawn, moved or resized (`takenIn`), a drop in the Layers list (`putIn`, which moves nothing), and putting down something new (`landingFor`). Where a rule could undo something done on purpose, it looks at what the move itself changed: a note left lying over a section, or put in one from the list while it lies elsewhere, stays as it was put. While a drag is on, what is dragged is painted over everything (`lifted` in the store), since it changes hands only when it is let go.

The tree orders things on screen (`paintOrder`): what a section or a frame holds is painted right over it, whichever of them is older, so nothing put in one is ever under it and a press inside the inner one is on it. Between things in one place, on the board itself or in one section or frame, the order of the file is the order of the paint, for every kind of thing, connectors among them. A new thing goes to the end of the file, in front; a section drawn with the tool goes to the start, behind what it is drawn around.

Until version 2 of the board file the kind of a thing came first: sections, then frames, then the rest, then connectors. A file from then is sorted that way once, as it is read (`inPaintedOrder` in `shared/board.ts`), and looks as it did unless something lay across the edge of a section or a frame. Reading never writes: the file gets its new order and its `"version": 2` with the next save.

On the page nothing is ever moved to change what covers what. An element that is moved in the page starts over: the frame a screen has under Preview loads again, a transition restarts, a list scrolled inside a component goes back to its top. And what holds what can change in the middle of a drag, as a note crosses the edge of a section. So everything stays in the order it was first drawn in and carries its place in the paint as a `z-index` (`Canvas.tsx`). The number is put on the element and not handed to the item, so a change of order draws no item again.

A section or a frame takes the pointer all over. A click on the empty part of one selects it. A drag from there does what Figma and FigJam do, measured in both: it draws a selection box and the section stays put, unless the section is already selected, in which case it moves with what it holds. A drag by the name always moves it. One with nothing in it has nothing to sweep up, so it is moved by a drag like any other item, as an empty frame is in Figma. The press is a `marquee` gesture that remembers what it started on (`canvas/gestures.ts`): let go without a drag, that is what it selected. The board slides to bring a selection out from under the right panel only when the press itself was where the panel now is, so a click in the middle of a large section never moves the board.

**Putting things down.** Note, Text, Section and Image each put one item down. While one of them is picked, the item's footprint is drawn under the pointer in the world, faint, at the size a click gives it and with its middle at the pointer, so it is plain where it will go (`Footprint` in `canvas/Canvas.tsx`, `footprint` in `app/items.ts`). A click puts it exactly there. A drag past a few pixels draws it to size instead, from the corner where the press was. Text drawn that way keeps the width of the drag. Where the pointer is over the canvas is kept outside the store (`app/pointer.ts`), since it changes with every move, and is copied into the store only while one of these tools is picked.

**A screen is made, not drawn.** The Screen button (`F`) puts one down at once (`newScreen` in `app/layout.ts`): as large as a desktop, to the right of the last screen with their tops level and clear of every other one, or in the middle of the view when it is the first. It is selected and shown whole, with the Components tab open beside it. An empty board says nothing about being empty, and neither does an empty screen: there is no hint text for either.

**A way back.** A change that takes a lot with it says so in a note at the bottom with an Undo button (`toast(text, { undo: true })` in the store): deleting one thing that holds others, deleting five things or more, unwrapping, and adding layout to a screen. The note stays 8 seconds and goes at the next recorded change, since its Undo would then undo something else. Deleting a board says "Deleted Customers" in the same note, with an Undo of its own (`toast(text, { undo: fn })`): it brings the file back from `matter/.trash/` to its place in the list, and opens it if it was the open one. `Cmd Z` does not, since that is the history of what is on the open board.

**Around the canvas.** Two bars sit along the bottom (`Dock` in `panels/Toolbar.tsx`): the tools in the middle, with the Screen button, undo and redo, and Preview at the end, and in the right corner how the board is looked at, which is the zoom, the theme and the shortcuts. They are one grid row whose outer columns share what is left, so the tools are in the middle of the window while the corner bar fits in its share and move over before they would touch it. `Dock` measures the two bars and says how they fit: `wide`, `lifted` when the left panel could no longer reach down beside the tools, so it ends above them, and `stacked` when the two bars no longer fit side by side, so the corner bar goes over the tools and every panel ends above both. Nothing overlaps at any width. Command `\` puts all of it away (`bare` in the store): the whole layer is made clear and inert and nothing is unmounted, so it comes back exactly as it was, scrolled where it was. Nothing is saved about it, so a reload shows everything again, and asking for the shortcuts with `?` brings it back too.

The right panel holds only what can be changed about the selection. What a component is for, its states and its props are in its details, which a button beside its name in the panel opens. A side an item works out for itself, such as a component's width, shows what it came to: typing over it sets it, and emptying the field hands it back to the item. The one exception is a component held by a page or by another component, which names its `parent`: see [Pages, and components inside components](#pages-and-components-inside-components).

The dots behind the board are painted on a `<canvas>`. They sit on world coordinates at a spacing that is always a power of two, and a finer level fades in as there is room for it, so they keep their size on screen and never crowd or vanish at any zoom (`canvas/dot-grid.ts`).

A drag or a resize snaps to what is on screen (`shared/snapping.ts`). The moving box, or the box around everything moving, lines its edges and center up with the edges and centers of the other items when they come within 6 px, and a guide is drawn through all of them. Where nothing lines up, a box snaps to the spot that leaves equal gaps between its neighbors, and the gaps are marked. Each axis is decided on its own. A resize that keeps its shape does not snap.

A connector (an item of type `arrow`) has two ends, and each is attached to an item, fixed to one side of an item, or left at a point. Attached, it is drawn to the edge of the item and has no position of its own, so it cannot go stale. The line between them is worked out fresh every time it is drawn (`shared/connector.ts`): straight, an elbow of right angles that leaves each item by the side it is on and goes around it when it must, or a curve. The only thing an elbow remembers is where its middle stretch was dragged to. A shape's outline, and where a line meets it, come from `shared/shapes.ts`; heads and dashes from `shared/arrow-look.ts`.

What a note, a text, a shape, a connector or a section looks like is set in one place, the style bar over the selection (`panels/StyleBar.tsx`), and nowhere in the right panel.

### Groups

A group is an item with no place and no size (`type: "group"`), and each thing in it names it with `group` (`shared/groups.ts`). So the list stays flat, a group is where its things are, and nothing has to be kept in step as they move. Only things on the board itself are grouped: what a page or a component holds is laid out by that, and is kept together by wrapping it. Every change to a board ends with `tidyGroups` (`shared/board.ts`, called from `change`), which takes away a group left with fewer than two things and any `group` that cannot be, so no action has to clean up after itself.

For paint and for the Layers list a group is one thing at the place of its line (`holdersOf` in `app/items.ts`). What is in a group stays in it: it is listed under a section or a frame only when that one is in the group too. The group itself says which section or frame it is in, like anything else, and what is in it is straight in the group. `groupInPlace` puts a new group where the one of its things furthest forward was painted, so grouping a note on a section with one beside it leaves the note over the section.

A press picks among the groups a thing is in by the rules a press already has for what a page holds (`groupPick`, over `clickPick` and `drillPick` in `shared/pick.ts`): the outermost group first, a double click one level in, and from then on the things at that level. `Cmd` or `Ctrl` goes straight to the thing. A box drawn from inside the edge of the group the person is in picks among what is in it (`pickAtLevel`). The line around a group stands 4 clear of what is in it at any zoom and is drawn in the overlay (`groupRect` in `canvas/overlay.tsx`): solid with four corners when it is selected, thin under the pointer, and dashed for the group the person is in.

### Pictures

The Image tool puts down an empty picture: a click for 360 x 240, a drag for any size. It is an `image` item with no `src`, so it is saved like anything else and can wait as long as it likes. Matter asks for a file only when it is asked to: the Choose image button on the empty picture, the same button in the right panel, a double click, Enter, a file dropped on it, or a paste while it alone is selected. The picture is then shown whole inside the box that was drawn, as large as fits and never larger than it is, and the item takes the picture's shape, so a picture's box is always the picture. A file dropped or pasted anywhere else still lands as a picture of its own.

## The board format

See [docs/board-format.md](docs/board-format.md). The choices behind it:

- **One flat list** with absolute positions. Easy to write by hand or by script, nothing to keep consistent. A component inside a page or another component is still an entry in that list: it names its `parent` and has no position, because the project's layout decides where it is. A group is an entry too, and what is in it names it with `group`.
- **One item per line**, keys in a fixed order, so diffs are small and merges are sane.
- **Ids are stable** and only attached connector ends refer to them.
- **Forgiving to read, strict to write.** Matter fills in what a hand-written file leaves out and writes it back complete.

## Component definitions

See [docs/components.md](docs/components.md). A definition is a plain object, so a project does not import anything from Matter to write one, and a project that already has a gallery of examples in a similar shape can be read as it is.

## Matter's interface

Light, quiet, built from a small set of its own components (`src/client/ui`): buttons, fields, a menu, a select, a switch, tabs, panels, rows and one scrolling area. Every control on screen is one of these. Styling is plain CSS in one file, with tokens as custom properties.

The details, and the right panel as things are selected and let go, come and go with one motion (`ui/presence.ts`): a panel that is closing stays mounted and inert, showing the last thing it held, until the motion ends.

The side panels roll up into their own header (`ui/roll.ts`). Only the height moves: the header, its button and everything in the panel stay where they are and are covered from the bottom up, so nothing wraps anew, nothing else on screen moves, and the button that brings the panel back is under the pointer that put it away. The stylesheet says how tall a panel is each way, and the motion runs between the two heights it measures. Pressed again on the way, it turns back from where it is. Where the system asks for reduced motion it happens at once.

Each side panel is made wider by its inner edge (`PanelEdge` in `ui/panel.tsx`): a strip as wide as the room that is empty beside every row, so it covers nothing, with a line that shows under the pointer. The width is in the store (`widths`), held between the least and the most `app/sidebar.ts` allows, and kept in the browser for the project. Everything that needs to know how much of the window a panel takes asks `panelReach`: the free part of the canvas, the details, the bars. A double click on the edge puts the usual width back, and with the keyboard on it the arrows move it.

What scrolls in a panel or in the details is one part, `Scroll` (`ui/scroll.tsx`). An edge it runs past fades out over 24 px, by how much is hidden there, and is sharp once there is nothing more. That takes the place of a line under a header or over a footer.

### Right-click menus

A right-click opens a `ContextMenu` (`ui/menu.tsx`) at the pointer: the surface, the items and the arrow keys of `Menu`, with no icons and the keys at the right. The two share one inner piece, `MenuList`, which gives the first item the keyboard once the menu is placed, walks the items with the arrow keys, and closes on a press elsewhere, Escape or Tab. A menu at the pointer also closes on the wheel and when the window loses the keyboard, lets no other key through to the board while it is open, and on Escape gives the keyboard back to what had it. It is placed by `placeFloating` from a point (`pointBox`), 2 px under the pointer, and opens upward where there is no room.

There is one menu for the whole of Matter: the store holds it (`menu`: where the pointer was and what it is for), `panels/Menus.tsx` draws it, and opening another replaces it, so there is never more than one. Opening another board closes it. What it lists is decided in `app/menu.ts` (`listedFor`): what cannot be done is not listed, and `MenuGroups` leaves out a group with nothing in it together with its line. The keys shown are the ones that do the same from the keyboard.

What a right-click does first is what a click there would: it selects the thing, and something already selected stays selected with everything beside it. On the board that is `onContextMenu` in `canvas/gestures.ts`, which reads the press the way `onPointerDown` does, so a screen's own layout is never the target: its empty room, its name and its Preview button are the screen. On a part, when a click would pick the part, the menu is the part's, and has Details alone. On the bare board the selection is let go. With a tool that puts things down, the tool is put down first and what is under the pointer is found by where things are, since the board takes every press itself then. A row in Layers, a board's row, a tile and a picture in a component's details each open their own. The picture hears it with a plain listener, as it hears a drag: what the project draws never reaches Matter's React. A board's row is not opened by the right-click, and stays filled while its menu is open (`data-menu`). The button on a board's row opens the same list (`BoardItems`).

A press with the right button, or on a Mac a click with Control held, picks nothing up and starts no drag (`isMenuPress` in `shared/platform.ts`). The Menu key and Shift F10 open the menu from the keyboard (`menuKey` in `app/shortcuts.ts`): for what is selected, at the middle of it, when the keyboard is on the board, and otherwise for the row or tile the keyboard is on, which hears it as a right-click on its middle.

The browser's own menu is left alone with Shift held, where words are typed, on the Tokens tab, on a component that is open, and all through Preview. Everywhere else on Matter's panels and bars there is no menu and the browser's is held back (`holdBackMenu`, on the shadow root, after everything inside has heard the press), so a right-click never opens one kind of menu here and another there.

Cut and Copy in a menu write the clipboard themselves, and Paste reads it (`navigator.clipboard`), which a browser may refuse or ask about. Refused, a note says which key to press, since the key needs no asking. Paste is not listed where the browser has no way to read the clipboard. Paste here puts things where a drop at the pointer would (`pasteText` with `drop`): over a screen, components go into its layout.

### Keys

Everything a button does has a key (`app/shortcuts.ts`, and `app/keys.ts` for what the keys of the boards, the panels and the bars do). In a browser, Command with a letter or a digit is mostly the browser's own, so the new keys go with Option: the boards by number, the tabs, the sections that fold, the panels and the bars. Option keys, the brackets, the slash, the backslash and the digits are read by where the key is (`event.code`), since Option changes what a key types. Option with a tool's letter does what the letter alone does. No shortcut uses Command with Option, which is AltGr on many keyboards. Command G and Command S are taken only where they mean something here: G while something is selected, S outside Preview. Command S is heard before anything else on the page, since a field keeps the keys typed in it to itself, and a value still being typed in a panel is taken first. In Preview, and with a component's details open, the keys that change the board are off. Off a Mac, letting go of Alt is kept from the browser's menu.

A control the keyboard was taken to on purpose, with Tab or with a key that goes to a panel, is pressed by Enter and Space and left by Escape (`app/reach.ts`). A control that was only pressed with the pointer keeps the keyboard too, but the keys are still the board's: Space still moves the view after a press on a tool.

**Key caps.** While Option or Command is held, the key of every control that has one is drawn on the control (`panels/KeyHints.tsx`). Option shows every key with Option in it and every plain key. Command shows every key with Command in it. Shift as well narrows either to the keys that use both. The one rule is that a cap shows only if pressing its key now, without letting go, does it: so nothing is shown while typing, dragging or placing, while a menu or a popover is open, in Preview, with everything put away, on a button that is switched off, or on a control that is scrolled away or covered (`elementFromPoint` at its middle has to find it). With two or more things selected, Option with A, S, H and V lines them up, so the tools that have those letters show no cap. With a component's details open only the keys that still work show.

A control says its key with `data-keys`, which the shared controls write from their `shortcut` prop, and where its cap goes with `data-keys-at`. The few that go by where a thing is are found by `app/reach.ts`, which the key handlers use too, so a cap is always on the thing its key does: the sections that fold, counted down the left panel and then the right, the first field of the right panel, and the first control of the style bar. The caps are all drawn in the layer over the panels, since a panel clips what leaves it. Where one goes is plain arithmetic (`ui/keycaps.ts`): under a control and 5 over its lower edge, over one where another row is right under it, beside a button at the end of a heading, or inside the end of a row or a field. On a layer's row that is before the padlock and the eye the row shows at its end (`rowBox` in `panels/KeyHints.tsx`), so it covers neither. Caps on one line that would touch are spread 2 apart, and none is nearer than 4 to the window's edge. They come up 300 ms after the key goes down, so a shortcut pressed at once shows nothing, and go on release, any other key, a press, the wheel, a scroll, a new size of the window, or the window losing the keyboard. They come back once every modifier has been let go. An open tooltip closes when they show. On a Mac a cap writes the whole chord. Elsewhere the held keys are left out of it, since their names are long.

**The sheet.** `?` opens the list of every shortcut, in four columns that wrap to fewer in a narrow window (`Help` in `panels/Toolbar.tsx`). It is drawn from data (`app/shortcut-list.ts`), and `shortcutLabel` in `shared/platform.ts` writes each key the way this computer shows it.

### The left panel

Three tabs, Components, Layers and Tokens (`panels/LeftPanel.tsx`), each as wide as the others. A board opens on Components. The panel starts 300 wide, 36 more than the one on the right, so the longest of the three words sits clear of the pill beside it. Layers holds the boards and a list of what is on the open one. Components holds the project's components. When the project's layout component has a direction control, the tab starts with a Layout group of two tiles, Row and Column: that component with its direction set (`DIRECTIONS` in `panels/Components.tsx`), pictured as three bars, since with nothing in it the component itself would be an empty box. The component is left out of its own group, and a project group named Layout is listed under the same heading. Tokens holds its design tokens, and is there only when the config names a stylesheet of them. While a token is unsaved its tab has a dot, and a footer on every tab says how many there are, with Revert and Save. Only the tab in view is mounted, so the tiles cost nothing while they are not shown. The address of a component's details opens the Components tab.

**Boards.** The list of boards (`Boards` in `panels/LeftPanel.tsx`) is in the order `matter/boards.json` keeps (`BoardStore` in `server/store.ts`): a board it does not name comes after the ones it does, by file name, so a project from before the file reads as it did. A new board goes last, a copy goes under its original as "Inbox copy", and a renamed one keeps its place. A drag of a row moves it: 3 px before it starts, the pointer is captured, Escape gives it up, and a board opens on a click and not on a press, so a drag opens nothing. Deleting the open board opens the one that takes its place, or the one over it when it was last. The Boards list and the Layers list are one kind of list (`.m-list`, `.m-list-row`) and share the mark for where a dragged row goes: a 2 px line in the gap, which starts where the names of that level do (`--m-drop-at`).

The Layers list (`panels/Layers.tsx`, `app/layers.ts`) is the tree `holdersOf` gives: an item is listed under the section, frame or group it is in. A drag in the list changes what a thing is in and where it is in the order, and never where it is on the board. A component with a `parent` is listed under that, in layout order, below whatever lies over the page. The one row or column that fills a screen is the screen's own layout and has no row (`shownTree`): what it holds is listed as the screen's, and a drop on the screen's row goes into it. Rows otherwise run from the front to the back, in paint order, so the list is the order and there is no other.

A click on a row selects its item and never moves the board (`selectLayer` in `app/actions.ts`). With Shift it selects every shown row from the anchor to that row (`rangeOf` in `app/layers.ts`): the anchor is the last row picked without Shift, or else the last selected row in the list, and a row under one already in the run is left out, since its holder brings it along. With Cmd or Ctrl it adds the one row or takes it away. Pointing at a row outlines the item on the board. A double click on the row's icon, or anywhere left of it, zooms to the item (`zoomToItems`); on the name it renames: a `name` on the item, or the `title` of a section or a frame. A name is kept in the board and is not part of an export. A component with no name of its own is followed by its own words in gray (`layerWords`): its label, title or name, else the first text it has, so nine of the same component can be told apart. A container is named Row or Column by the way it runs, with an icon to match. A selection made on the board opens the rows above it and scrolls its row into view. The rows under a selected row are tinted as one block (`data-within`), so what a section or a screen holds can be seen at a glance. While a row is dragged within 32 px of the top or bottom of the list, the list scrolls that way (`scrollNear`).

**Collapse layers** is the button at the right of the Layers heading (`collapseLayers` in `app/keys.ts`). It folds every section, frame, group and component in the list but the ones on the way down to what is selected (`layersToFold`). `Option L` does the same while the panel is open on Layers; otherwise it opens Layers, as before. Its cap is on the button while it folds, and on the tab while it opens.

**Lock and hide.** `locked` and `hidden` are flags on an item, written only when on. Each row ends in a padlock and an eye (`IconButton`), shown on the row under the pointer, on a selected row, and on any row where one of them is on; on such a row the one that is off keeps its place and is invisible, so the two never shift. A press on one acts on the whole selection when its row is selected, and on that row alone otherwise. `Shift Cmd L` and `Shift Cmd H` do the same for the selection, and so do Lock and Hide in the right-click menu. When only some of the selection is on, the act turns all of it on (`toggled` in `app/items.ts`).

What is locked is the item and everything it holds (`lockedIn`). The board leaves it alone: a press goes through it (`pointer-events: none` on `[data-locked]` under the Select tool, so the Preview button of a locked screen still works), and a drag, a carry, a nudge, align, distribute, the resize handles, the marquee and Select all skip it (`unlocked`). It can be picked in Layers, and from there it can still be renamed, deleted, put in order and given values in the panel.

What is hidden is the item, everything it holds, and a connector with an end on any of them (`unseenIn`). None of it is drawn (`drawnItems`), pressed, snapped to or dropped into, and a hidden component is left out of the layout tree, so it takes no room. Its row is gray. A hidden screen is not the one Preview opens, and exported code leaves out hidden components (`shownIn` in `shared/tree.ts`); a hidden screen asked for by name is still written.

A drag in the list makes two kinds of change, both of them plain changes to the flat list, and neither moves anything on the board. Moving a row among its neighbors changes the order of the file, and any row can go anywhere among them. Moving it into a section or a frame, or out of one, changes what it is in (`putIn`) and leaves it where it is drawn, whatever its size. A connector joined at both ends can be put in order and nothing else, because what it is in comes from its ends. A component dropped on a page's row, among what the page's layout holds, or on a component that takes others, goes into it by name at the place it was dropped, since there the order is the layout, and one dragged out stays where it was drawn. Let go among what floats over a screen, a component floats there too, and one the layout held stays where it is drawn. Anything else never goes among what a layout holds: there its line is drawn just above the first of them, where the loose things end (`looseTargetAt`).

### Folding

Every section heading in a panel folds, and so do each group of components, each group of tokens and each section or frame in the Layers list (`app/sidebar.ts`). What is folded, and which tab is showing, is kept in the browser for the project and not in a board. The panels list the project's things, which are the same on every board, and looking around must never change a board file. A search in Components shows its matches whatever is folded.

## Later, maybe

- Publish to npm, so `npx matter-canvas` is the one command.
- A real viewport for a screen on the board, as an option.
- A dark theme for Matter's own interface.
- Frameworks other than React. The runtime is the only part that knows React.

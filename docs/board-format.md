# The board format

A board is one JSON file. Matter writes it, people can read it, and anything that can write a file can make or change one. This page is the whole format.

## Where boards live

```
your-project/
  matter/
    boards/
      inbox-ideas.json     one file per board
    assets/
      screenshot.png       pictures used by any board
    .trash/                boards deleted in the app, kept in case
```

The file name is the board's id: lowercase letters, digits and dashes. The app shows the `name` inside the file. Renaming a board in the app renames its file to match.

The folder is `matter/` next to your `matter.config.ts`, or in the folder you started Matter on. The config's `dir` option moves it.

## A board

```json
{
  "version": 1,
  "name": "Inbox ideas",
  "items": [
    { "id": "area", "type": "section", "x": -40, "y": -60, "w": 820, "h": 420, "color": "gray", "title": "First pass" },
    { "id": "idea", "type": "note", "x": 0, "y": 0, "w": 220, "h": 220, "color": "yellow", "text": "Show the draft as a message" },
    { "id": "shot", "type": "image", "x": 260, "y": 0, "w": 480, "h": 300, "src": "assets/screenshot.png" },
    { "id": "link", "type": "arrow", "from": "idea", "to": "shot" },
    { "id": "look", "type": "arrow", "from": { "x": 520, "y": 380 }, "to": { "x": 640, "y": 250 } }
  ]
}
```

| Field | |
|---|---|
| `version` | Always `1` for now. |
| `name` | The board's name in the app. |
| `theme` | The name of the project theme the board is shown in. Leave it out for the project's first theme. |
| `items` | Everything on the board, back to front. |

Matter writes one item per line with the keys in a fixed order, so changes show up as small diffs. You do not have to match that when you write a file yourself: any valid JSON works, and Matter tidies it on the next save.

## Items

Every item has an `id` and a `type`. The id must be unique on its board and should stay the same for the life of the item, because arrows point at ids. Any string works; Matter makes ids like `note-k3f9x2`.

Every item but an arrow, or a component [held by another](#pages-and-components-inside-others), has `x` and `y`: its top left corner on the board, in pixels at 100% zoom. `x` grows to the right and `y` grows downward. Positions are always measured from the board's own origin, never from a section or a frame.

| `type` | Fields | Notes |
|---|---|---|
| `note` | `x`, `y`, `w`, `h`, `color`, `text` | Grows taller than `h` when the words need it. Default 220 x 220, yellow. |
| `text` | `x`, `y`, `size`, `text`, and `w` if you want it to wrap | Without `w` it is as wide as its longest line. |
| `image` | `x`, `y`, and `src`, `w`, `h` | Without a size it is 360 wide and keeps its shape. Without `src` it is an empty picture, waiting for one. See below. |
| `section` | `x`, `y`, `w`, `h`, `color`, `title`, and `theme` | A labeled area. Default 640 x 420, gray. |
| `frame` | `x`, `y`, `w`, `h`, `title`, and `theme`, `page` | A screen. Default 1440 x 900. With `"page": true` it is a page. See below. |
| `component` | `x`, `y`, `component`, and `state`, `values`, `link`, `w`, `h`, or `parent` and `slot` in place of a position | One of the project's components. See below. |
| `arrow` | `from`, `to` | Each end is the id of an item it is attached to, or a point `{ "x", "y" }` on the board. |

**Colors:** `yellow`, `pink`, `blue`, `green`, `purple`, `gray`.

**Text sizes:** `small`, `medium`, `large`, `huge`.

**Frame sizes** offered in the app: Desktop 1440 x 900, Desktop HD 1920 x 1080, MacBook Air 1280 x 832, iPad 820 x 1180, iPhone 17 402 x 874, iPhone 17 Pro Max 440 x 956, Android phone 412 x 915. Any size is allowed.

**Arrow ends.** An end given as an id is attached: the arrow runs to the edge of that item and follows it when it moves. An end given as a point stays where it is. The two can be mixed, so `{ "from": "idea", "to": { "x": 400, "y": 90 } }` points from a note at a spot on the board. An arrow needs no `x` and `y` of its own.

**`src`** is a path under the `matter/` folder, such as `assets/screenshot.png`, or a full `https://` address. Matter keeps PNG, JPEG, GIF, WebP, AVIF and SVG files.

**`theme`** on a board, a frame or a section is the `name` of one of the themes in the project's config, such as `"Dark"`. A frame or a section with a theme shows itself and everything wholly inside it in that theme; without one it follows the board. A name the config does not have counts as none.

**`link`** on a component is the id of a frame on the same board. Under Interact, a click on the component goes to that frame, and the component still does whatever it does in the app. A click on something with no link of its own follows the link of the nearest thing it is in. A link to anything that is not a frame on the board is dropped when the file is read.

**An empty picture** is an `image` with no `src`: a place kept for a picture, 360 x 240 unless it has a size. It is drawn as an empty box with a Choose image button. When a picture is put in it, the picture is shown whole, as large as fits that box and never larger than it is, and the item takes the picture's shape.

**`name`** is what the Layers list in the app calls an item. Any item but a section or a frame may have one; those two go by their `title`. Without a name, a note or a text goes by its first line, a picture by its file name, a component by its definition's name and state, and an arrow by what it joins.

Text in a note or a text item is plain. A line break is `\n`.

### Components

```json
{ "id": "send", "type": "component", "x": 300, "y": 400, "component": "button", "values": { "kind": "primary", "label": "Send" } }
```

| Field | |
|---|---|
| `component` | The id of a definition. It is the definition's `id`, or its name in lowercase with dashes: "Split Button" is `split-button`. |
| `values` | The controls that differ from where the definition starts them. Leave it out for the defaults. |
| `state` | The label of one of the definition's named states. Leave it out for the live component. |
| `w`, `h` | The size of the component's box. Leave either out and Matter works it out once the component has drawn. A component with a size of its own gets a box that fits it, and nothing is written. One that fills its container starts at the `width` that the definition, or the state, names, or 480 wide when it names none, and at the `height` it names when it fills the height too; those are written into the file. A size that is in the file is never changed. The component reflows inside its box and is never scaled. |

If no definition has that id, the board shows a small placeholder in its place and keeps the item as it is.

### Pages and components inside others

```json
{ "id": "inbox", "type": "frame", "x": 0, "y": 0, "w": 1440, "h": 900, "title": "Inbox", "page": true },
{ "id": "shell", "type": "component", "parent": "inbox", "component": "stack", "values": { "direction": "row", "fill": true } },
{ "id": "list", "type": "component", "parent": "shell", "component": "card" },
{ "id": "open", "type": "component", "parent": "list", "slot": "footer", "component": "button", "values": { "label": "Open" } }
```

| Field | |
|---|---|
| `page` on a frame | `true` makes the frame a page: it holds components one after the other from its top, as the app's own root element would. Left out, it is a plain frame. |
| `parent` on a component | The id of what holds it: a page, or a component whose definition has [`slots`](components.md#components-that-hold-others). |
| `slot` on a component | Which of its parent's slots it is in. Leave it out for the first. A page has no slots. |

A component with a `parent` is laid out by what holds it, so it has no `x`, `y`, `w` or `h`, and Matter writes none. Where it comes among the others in the same place is its order in the file: the earlier, the nearer the start. Matter keeps everything a component holds right after it in the file, but any order reads the same.

Only components can be held this way. A `parent` that is not on the board, is not a page or a component, or leads back around to the item itself is dropped, and the component is put on the board on its own. One named for a slot its parent does not have goes into the first.

## What contains what

Nothing in the file says that a note belongs to a section. A section or a frame carries whatever lies wholly inside its rectangle at the moment you drag it. So to put a component in a frame, give it a position inside the frame. An arrow goes along when each of its ends does: a point inside the rectangle, or an item that is being carried.

The Layers list in the app reads the same rule: an item is listed under the innermost section or frame that wholly holds it.

A component with a `parent` is the one exception. It is in what its `parent` names, whatever its rectangle, and goes wherever that goes.

## Paint order

Sections are drawn first, then frames, then everything else in the order of the file, then arrows. Later items cover earlier ones.

The Layers list shows the same order from the front to the back. Dragging a row there moves the item in the file.

What a page or a component holds is drawn inside it, in layout order, and the Layers list shows those first to last under whatever lies over the page.

## Matter is forgiving

When it reads a file, Matter fills in what is missing (an id, a size, a color) and skips what it cannot understand, and says so in the app. An arrow attached to an id that is not on the board is dropped, and so is one whose two ends are the same. A component whose `parent` cannot hold it is put on the board on its own. A file that is not valid JSON is left alone, and the board shows empty until it is fixed.

## Live changes

Matter watches `matter/boards/`. Save a board file from an editor, a script or an agent, and every open browser shows it within a moment. A change that arrives this way is one undo step in the app.

Matter saves about a third of a second after each change in the app, so do not write a board file while someone is also drawing on that same board in the browser: the later save wins.

## Writing a board from a script

```js
import { writeFileSync } from "node:fs";

const items = ["Research", "Sketch", "Build"].map((text, index) => ({
  id: `step-${index + 1}`,
  type: "note",
  x: index * 260,
  y: 0,
  w: 220,
  h: 220,
  color: "yellow",
  text,
}));

writeFileSync("matter/boards/plan.json", JSON.stringify({ version: 1, name: "Plan", items }, null, 2));
```

Open `http://127.0.0.1:5300/?board=plan` to go straight to it.

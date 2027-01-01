# The board format

A board is one JSON file. Matter writes it, people can read it, and anything that can write a file can make or change one. This page is the whole format.

## Where boards live

```
your-project/
  .matter/
    boards/
      inbox-ideas.json     one file per board
    boards.json            the order the boards are listed in
    assets/
      screenshot.png       pictures used by any board
    .trash/                boards deleted in the app, kept in case
```

The file name is the board's id: lowercase letters, digits and dashes. The app shows the `name` inside the file. Renaming a board in the app renames its file to match.

The folder is `.matter/` next to your `matter.config.ts`, or in the folder you started Matter on. The config's `dir` option moves it. A project that already keeps its boards in `matter/`, as the folder was called before, goes on using it: rename the folder to `.matter` when you like.

## The order of boards

```json
{
  "order": [
    "inbox-ideas",
    "plan"
  ]
}
```

`.matter/boards.json` lists board ids in the order the app shows them, one to a line. Matter writes it when a board is moved, made, copied, renamed or brought back, and reads it again whenever it changes. It is forgiving: a board the list leaves out comes after the ones it names, by file name, and an id with no file is passed over. With no `boards.json` at all, boards are listed by file name. A board file dropped into `boards/` by hand or by a script needs no line here.

## A board

```json
{
  "version": 2,
  "name": "Inbox ideas",
  "items": [
    { "id": "area", "type": "section", "x": -40, "y": -60, "w": 820, "h": 420, "color": "gray", "title": "First pass" },
    { "id": "idea", "type": "note", "x": 0, "y": 0, "w": 220, "h": 220, "color": "yellow", "text": "Show the draft as a message" },
    { "id": "shot", "type": "image", "x": 260, "y": 0, "w": 480, "h": 300, "src": "assets/screenshot.png" },
    { "id": "step", "type": "shape", "shape": "diamond", "x": 0, "y": 300, "w": 176, "h": 112, "fill": "blue", "text": "Sent?" },
    { "id": "link", "type": "arrow", "from": "idea", "to": "shot" },
    { "id": "next", "type": "arrow", "from": { "item": "idea", "side": "bottom" }, "to": "step", "line": "elbow", "label": "then" },
    { "id": "look", "type": "arrow", "from": { "x": 520, "y": 380 }, "to": { "x": 640, "y": 250 } }
  ]
}
```

| Field | |
|---|---|
| `version` | `2`. A file with `1`, or with none, is from before the order of `items` was the paint order. See [Paint order](#paint-order). |
| `name` | The board's name in the app. |
| `theme` | The name of the project theme the board is shown in. Leave it out for the project's first theme. |
| `items` | Everything on the board, back to front. See [Paint order](#paint-order). |

Matter writes one item per line with the keys in a fixed order, so changes show up as small diffs. You do not have to match that when you write a file yourself: any valid JSON works, and Matter tidies it on the next save.

## Items

Every item has an `id` and a `type`. The id must be unique on its board and should stay the same for the life of the item, because connectors point at ids. Any string works; Matter makes ids like `note-k3f9x2`.

Every item but a connector, a [group](#groups), or a component [held by another](#pages-and-components-inside-others), has `x` and `y`: its top left corner on the board, in pixels at 100% zoom. `x` grows to the right and `y` grows downward. Positions are always measured from the board's own origin, never from a section or a frame.

| `type` | Fields | Notes |
|---|---|---|
| `note` | `x`, `y`, `w`, `h`, `color`, `text`, and `size` | A sticky note. Grows taller than `h` when the words need it and is never shorter. Default 240 x 240, yellow. See below. |
| `shape` | `shape`, `x`, `y`, `w`, `h`, `text`, and `fill`, `border`, `dashed`, `size`, `align` | A shape with words inside. Default a rectangle, 176 x 112. See below. |
| `text` | `x`, `y`, `size`, `text`, and `w` if you want it to wrap | Without `w` it is as wide as its longest line. |
| `image` | `x`, `y`, and `src`, `w`, `h` | Without a size it is 360 wide and keeps its shape. Without `src` it is an empty picture, waiting for one. See below. |
| `section` | `x`, `y`, `w`, `h`, `color`, `title`, and `theme` | A labeled area. Default 640 x 420, gray. |
| `frame` | `x`, `y`, `w`, `h`, `title`, and `theme`, `page` | A screen. Default 1440 x 900. With `"page": true` it is a page. See below. |
| `component` | `x`, `y`, `component`, and `state`, `values`, `link`, `w`, `h`, or `parent` and `slot` in place of a position | One of the project's components. See below. |
| `arrow` | `from`, `to`, and `line`, `bend`, `fromHead`, `toHead`, `color`, `thickness`, `dashed`, `label`, `labelAt` | A connector. Each end is attached to an item or left at a point `{ "x", "y" }` on the board. See below. |
| `group` | none of its own | Things kept together. Each thing in it names it with `group`. See [Groups](#groups). |

Anything loose on the board can also say which section or frame it is in, with `in`. See [What contains what](#what-contains-what).

**Colors:** `yellow`, `pink`, `blue`, `green`, `purple`, `gray`.

**Text sizes:** `small`, `medium`, `large`, `huge`.

**Frame sizes** offered in the app: Desktop 1440 x 900, Desktop HD 1920 x 1080, MacBook Air 1280 x 832, iPad 820 x 1180, iPhone 17 402 x 874, iPhone 17 Pro Max 440 x 956, Android phone 412 x 915. Any size is allowed.

**Notes.** A note made in the app has `"size": "auto"`: its words are large and step down as they fill it, so a few words read from far off and a long note still fits. A note without `size` always has the small size, which is how notes were written before, so an old board reads as it did. A note with no `w` and `h` is 240 x 240 with `"size": "auto"` and 220 x 220 without.

**Shapes.** `shape` is one of `rectangle`, `rounded`, `ellipse`, `diamond`, `parallelogram` (data in a flow chart) or `cylinder` (a database). Everything else may be left out:

| Field | Values | Left out |
|---|---|---|
| `fill` | a color, or `none` | white |
| `border` | a color, or `none` | charcoal |
| `dashed` | `true` | a solid border |
| `size` | a text size | `small` |
| `align` | `left`, `right` | the words are centered |

A shape grows taller than `h` when its words need it, like a note.

**Connectors** are the items of type `arrow`. A connector needs no `x` and `y` of its own.

An end is one of three things:

- the id of an item, such as `"idea"`: attached to it. The line runs to the edge of that item, on whichever side faces the other end, and follows it when it moves.
- an item and a side, such as `{ "item": "idea", "side": "right" }`: fixed to the middle of that side. Sides are `top`, `right`, `bottom`, `left`.
- a point, such as `{ "x": 400, "y": 90 }`: it stays where it is.

The three can be mixed, so `{ "from": "idea", "to": { "x": 400, "y": 90 } }` points from a note at a spot on the board. A connector attaches to a note, a text, a shape, a picture or a component.

| Field | Values | Left out |
|---|---|---|
| `line` | `elbow`, `curved` | a straight line |
| `bend` | `{ "x": 320 }` or `{ "y": 140 }` | an elbow bends halfway |
| `fromHead`, `toHead` | `none`, `arrow`, `triangle`, `dot`, `diamond` | nothing where it starts, an arrow where it ends |
| `color` | a color | charcoal |
| `thickness` | `thin`, `thick` | regular |
| `dashed` | `true` | a solid line |
| `label` | words drawn on the line | none |
| `labelAt` | how far along the line the words sit, from 0 at the start to 1 at the end | 0.5, the middle |

`bend` belongs to an elbow, and says where the stretch in its middle lies on the board: `x` for a stretch that runs up and down, `y` for one that runs across. Matter writes it when that stretch is dragged, and the line keeps it as the items move.

**`src`** is a path under the `.matter/` folder, such as `assets/screenshot.png`, or a full `https://` address. Matter keeps PNG, JPEG, GIF, WebP, AVIF and SVG files.

**`theme`** on a board, a frame or a section is the `name` of one of the themes in the project's config, such as `"Dark"`. A frame or a section with a theme shows itself and everything [in it](#what-contains-what) in that theme; without one it follows the board. A name the config does not have counts as none.

**`link`** on a component is the id of a frame on the same board. In Preview, a click on the component goes to that frame, and the component does nothing of its own. A click on something with no link of its own follows the link of the nearest thing it is in. A link to anything that is not a frame on the board is dropped when the file is read.

**An empty picture** is an `image` with no `src`: a place kept for a picture, 360 x 240 unless it has a size. It is drawn as an empty box with a Choose image button. When a picture is put in it, the picture is shown whole, as large as fits that box and never larger than it is, and the item takes the picture's shape.

**`name`** is what the Layers list in the app calls an item. Any item but a section or a frame may have one; those two go by their `title`. Without a name, a note or a text goes by its first line, a picture by its file name, a component by its definition's name and state, a shape by its first line or its kind, and a connector by its label or by what it joins. A component without a name also shows its own words after that, in gray: what its label, title or name control holds. A name is for the list only and is left out of exported code.

**`locked`** and **`hidden`** are `true` or left out, on any item. A locked item cannot be picked or moved on the board, and neither can anything [in it](#what-contains-what); it can still be picked in the Layers list. A hidden item is not drawn, and neither is anything in it or a connector attached to it. A hidden component in a layout takes no room there. Hidden things are left out of Preview and out of a screen's code. Matter writes neither field when it is off, and reads anything but `true` as off.

Text in a note, a text item, a shape or a label is plain. A line break is `\n`.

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
| `sized` on a component inside another | A size Matter sets itself, for a component that has no prop for it: `{ "w": 240, "h": "fill" }`. Each side is a number of pixels, `"fill"` for all the room there is, or `"hug"` for only what it needs. A side left out is as the component and what holds it make it. |
| `page` on a frame | `true` makes the frame a page: it holds components one after the other from its top, as the app's own root element would. Left out, it is a plain frame. |
| `parent` on a component | The id of what holds it: a page, or a component whose definition has [`slots`](components.md#components-that-hold-others). |
| `slot` on a component | Which of its parent's slots it is in. Leave it out for the first. A page has no slots. |

A component with a `parent` is laid out by what holds it, so it has no `x`, `y`, `w` or `h`, and Matter writes none. Where it comes among the others in the same place is its order in the file: the earlier, the nearer the start. Matter keeps everything a component holds right after it in the file, but any order reads the same.

When the one thing a page holds is the project's [layout component](components.md#naming-your-layout-component), live and not in one of its states, the app treats it as the screen's own layout: it is never picked or listed by itself, and its settings are in the screen's panel. The file is the same either way.

Only components can be held this way. A `parent` that is not on the board, is not a page or a component, or leads back around to the item itself is dropped, and the component is put on the board on its own. One named for a slot its parent does not have goes into the first.

## What contains what

A thing on the board says which section or frame it is in with `in`.

```json
{ "id": "plans", "type": "section", "x": 0, "y": 0, "w": 600, "h": 400, "color": "gray", "title": "Plans" },
{ "id": "first", "type": "note", "in": "plans", "x": 40, "y": 100, "w": 220, "h": 220, "color": "yellow", "text": "In the section" },
{ "id": "over", "type": "note", "in": null, "x": 320, "y": 100, "w": 220, "h": 220, "color": "blue", "text": "On the board, over the section" },
{ "id": "placed", "type": "note", "x": 40, "y": 500, "w": 220, "h": 220, "color": "green", "text": "Placed by where it lies" }
```

| `in` | |
|---|---|
| The id of a section or a frame | The item is in it, wherever it is drawn. It is listed under it in Layers, painted over it, shown in its theme, and moved, copied and deleted with it. |
| `null` | It is in none: on the board itself, even when it lies over a section. |
| Left out | It is placed by where it lies: in the smallest section or frame that wholly holds its rectangle, or else on the board. A connector counts by the line it draws, and a group by the box around what is in it. |

So a file that never mentions `in` still works, whether it was written by hand, by a script, or before Matter kept this. To put a note in a section, give it a position inside the section. Matter reads such a file and writes nothing.

From the first change someone makes on the board, every loose thing says what it is in, and after that only an act that means to changes it:

- Letting go of a drag puts a thing in the front-most section or frame under the pointer that it fits in, or on the board. Hanging over an edge changes nothing, and holding `Space` as you let go keeps it in what it was in.
- The arrow keys and a typed position take a thing out only once it is wholly outside what holds it, and into a section only once it is wholly inside one.
- A section that is drawn, moved or resized takes in what it comes to cover wholly. Resized, it lets go of what is left wholly outside. A frame takes in what it covers only when it is made.
- A drag in the Layers list puts a thing in another section, frame or group, and moves nothing on the board.
- Something new, pasted or duplicated goes just above the selected layer in what that is in, or on top of the section or frame it was put down in.

What Matter writes is the id for a thing in a section or a frame, `null` for a thing in none whose top left corner is over a section or a frame, which could otherwise be read as in it, and nothing for the rest.

A connector attached at both ends never has `in`: it is in the innermost section or frame that both of its ends are in. A component with a `parent` has none either. It is in what its `parent` names, whatever its rectangle, and goes wherever that goes.

An `in` that names nothing on the board, names something that is not a section or a frame, or leads back around to the item itself, counts as `null`, and Matter says so.

## Groups

A group keeps things together, to be picked, moved, copied and deleted as one.

```json
{ "id": "steps", "type": "group", "name": "Address steps" },
{ "id": "ask", "type": "note", "group": "steps", "x": 0, "y": 0, "w": 220, "h": 220, "color": "yellow", "text": "Ask for the address" },
{ "id": "found", "type": "shape", "shape": "diamond", "group": "steps", "x": 300, "y": 54, "w": 176, "h": 112, "text": "Found?" },
{ "id": "then", "type": "arrow", "group": "steps", "from": "ask", "to": "found" }
```

| | |
|---|---|
| An item of type `group` | A line of its own, with an `id` and, if it was given one, a `name`. It has no position and no size: it is where the things in it are. |
| `group` on an item | The id of the group the item is in. Anything on the board itself can be in one: a note, a text, a shape, a picture, a connector, a section, a frame, a loose component, or another group. |

A group has two or more things in it. A component with a `parent` is never in one: what holds it lays it out. What a grouped section or frame holds goes along with it, as it always does, and is not in the group itself. A connector is in a group only when it says so, and its ends stay attached either way.

In the Layers list a group is one row with its things under it. A group says which section or frame it is in with `in`, like anything else, and the things in it are straight in the group. One of them is in a section or a frame only when that section or frame is in the group too.

## Paint order

The order of `items` is the order they are painted in: a later item covers an earlier one. That goes for every kind of item, so a section can be in front of a note and a connector behind one.

One thing comes before the order of the file: what a section or a frame holds is always painted over it, right after it, whichever of the two comes first in the file. So nothing you put in a section is ever hidden under it, and the order of the file only decides between things that are in the same place: both on the board itself, or both in the same section or frame.

A group is painted as one thing, at the place of its own line among the items around it. The things in it are painted there in the order of their lines, wherever in the file those are.

The Layers list shows the same order from the front to the back. Dragging a row there moves the item in the file.

In a file from version 1 the order meant less: sections were painted first, then frames, then everything else, then connectors, each kind in the order of the file. Matter sorts such a file into that order when it reads it, so the board looks as it did, and writes `"version": 2` the next time the board is saved. Opening a board never changes its file.

What a page or a component holds is drawn inside it, in layout order, and the Layers list shows those first to last under whatever lies over the page.

## Matter is forgiving

When it reads a file, Matter fills in what is missing (an id, a size, a color) and skips what it cannot understand, and says so in the app. A connector attached to an id that is not on the board is dropped, and so is one whose two ends are the same. A setting it does not know, such as a color that is not one of the six, counts as left out. A component whose `parent` cannot hold it is put on the board on its own. A `group` that names no group on the board is dropped, and a group left with fewer than two things is taken away and the one thing stays. An `in` that cannot be counts as `null`. A file that is not valid JSON is left alone, and the board shows empty until it is fixed.

## Live changes

Matter watches `.matter/boards/`. Save a board file from an editor, a script or an agent, and every open browser shows it within a moment. A change that arrives this way is one undo step in the app.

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

writeFileSync(".matter/boards/plan.json", JSON.stringify({ version: 2, name: "Plan", items }, null, 2));
```

Add `?board=plan` to the project's link, as in `http://127.0.0.1:5300/your-project/?board=plan`, to go straight to it.

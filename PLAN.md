# Matter: what is left to build

A checklist of every screen and feature still to build, in build order. The [spec](SPEC.md) explains the why and the how; this file only tracks the what. Tick a box when it ships.

## The rule

No half-built features. A feature ships when it works on a real project (Sunup, not just the sample app), is tested, and has no dead ends. Until then it stays off the screen. Breadth waits until the loop below is strong.

## The loop comes first

Everything else in this file is ordered behind making this loop fast and reliable:

1. **See.** Every screen and state of the real app, live. Never stale, never silently broken.
2. **Point.** Click any element and Matter knows the exact file and line. An agent can be told "this one".
3. **Change.** Simple things by hand (text, spacing, color). Anything else by an agent, from the same selection.
4. **Check.** The result shows in under 100 ms, in every frame the change touched.
5. **Keep.** Undo it, or keep it as a clean diff a careful engineer would have written.

What that means for the order:

- Step 2 (the edit loop) is next, and nothing else starts until it is solid on real code.
- A thin slice of step 5 moves up right behind it: an agent can read what is selected and take a screenshot. Agents are half of the loop.
- Undo and checkpoints from "Versions and history" are part of the loop, not an extra.
- Parked until the loop is proven: pages, sections, notes, rulers, library browser, multiplayer, previews.
- Not planned: an animation timeline editor. Animations are real, so they play. Revisit only if real use asks for it.

## Built so far

- [x] Desktop app (Electron) that opens a Vite + React project folder
- [x] Welcome screen: open a folder, recent projects
- [x] Canvas: live frames, pan, zoom, zoom menu, dot grid
- [x] Sidebar: list of frames by group, problems list
- [x] Select a frame, drag it, snap guides, layout saved to `matter/canvas.json`
- [x] Toolbar with Move and Hand tools
- [x] Frames reload when the code changes

## The screens

Every screen the product needs, and where it stands.

| Screen | Where | Status |
| --- | --- | --- |
| Welcome | Desktop | Built. Needs: new project, clone from GitHub, sign in |
| Editor | Desktop, web later | Canvas only. Needs everything in steps 1 to 3 below |
| Add Matter to a project | Desktop | Not built |
| Settings | Desktop | Not built |
| Version history and visual diff | Editor | Not built |
| Review changes (agent and exploration) | Editor | Not built |
| Agents and MCP setup | Editor | Not built |
| Sign in and sign up | Desktop and web | Not built |
| Home: your projects | Desktop and web | Not built |
| Organization: members, roles, billing | Web | Not built |
| Project settings | Desktop and web | Not built |
| Share dialog | Editor | Not built |
| Preview link viewer (no account) | Web | Not built |
| Comments and tasks | Editor and preview viewer | Not built |
| Library browser | Editor | Not built |

## Step 1 leftovers: canvas basics

Small things a design tool is expected to have. None are risky.

- [ ] Select several frames: Shift click, drag a box around them
- [ ] Move with arrow keys (Shift for 10)
- [ ] Duplicate, delete and rename a frame (these edit the frames file)
- [ ] Resize a frame to change its viewport, with device presets (phone, tablet, desktop)
- [ ] Right click menu on frames and on the canvas
- [ ] Undo and redo for canvas moves
- [ ] Distance labels while dragging, and equal spacing snaps
- [ ] Hold a key to turn snapping off
- [ ] Tidy up: arrange selected frames in a row or grid
- [ ] Pages, to split a big project into several canvases
- [ ] Sections, to group frames under a title
- [ ] Notes on the canvas
- [ ] Rulers and a pixel grid when zoomed far in
- [ ] Use mode: click into a frame and use it like the real app
- [ ] New frame dialog: pick a component or route, a size and a mode
- [ ] Top bar: project name, page switcher, share button
- [ ] Command palette and a keyboard shortcuts sheet
- [ ] Settings screen: theme, shortcuts, live frame limit
- [ ] Clear error screens: project will not start, unsupported project, missing dependencies
- [ ] "Add Matter to this project": scan the repo for components and routes and write the first frames
- [ ] Installers for Mac, Windows and Linux, with auto update

## Step 2: the edit loop

Click an element, change it, and the source file is rewritten. The riskiest part of the product, so it comes next.

- [ ] Source IDs: every element in a frame maps back to its place in the code
- [ ] Frame runtime: reports element boxes and answers "what is under the pointer"
- [ ] Hover outline and click to select an element inside a frame
- [ ] Double click to go deeper, Escape to go up, breadcrumb of parents
- [ ] Selection box with size label, drawn above the frames
- [ ] Edit text in place
- [ ] The five first ops: set class, set text, insert, move, delete
- [ ] Instant feedback while dragging, source rewritten on release
- [ ] Clean diffs that keep the file's formatting
- [ ] Undo and redo for edits
- [ ] "This changes 12 places" notice for loops and shared components
- [ ] Fallback when a style cannot be edited directly: hand the change to an agent

## Step 3: design tools

### Left panel

- [ ] Layers tree for the selected frame: expand, select, rename, reorder by drag, hide
- [ ] Components tab: every component in the project, drag onto a frame to insert
- [ ] Assets tab: images and icons, drag to insert
- [ ] Search across frames, layers and components

### Right panel (design)

- [ ] Layout: direction, gap, padding, alignment, wrap (flex and grid only)
- [ ] Size: width, height, fill, hug, min and max
- [ ] Position and spacing shown on the canvas as draggable handles
- [ ] Typography: font, size, weight, line height, spacing, alignment, color
- [ ] Fill, border, radius, shadow, opacity
- [ ] Every value can be picked from a token, with the token name shown
- [ ] Component props and variants as form controls
- [ ] Per-frame settings: viewport, mode, mock data, live data
- [ ] Code tab: the element's source, with "open in editor"

### Toolbar

- [ ] Frame tool: draw a new frame
- [ ] Box tool: draw a `div` into a frame
- [ ] Text tool
- [ ] Image tool
- [ ] Insert component
- [ ] Comment tool
- [ ] Light and dark toggle for the whole page

### Tokens and modes

- [ ] Tokens panel: colors, type, spacing, radius, shadows
- [ ] Add, rename, edit and delete a token (writes `matter/tokens/`)
- [ ] Modes manager: light, dark and custom modes, with a value per mode
- [ ] Same frame shown in two modes side by side
- [ ] Token drift warnings: hardcoded values that should be tokens

### More ops

- [ ] Set prop, wrap, extract to a component
- [ ] Copy, paste and duplicate elements, within and across frames
- [ ] Drag to reorder inside flex and grid, with drop markers

### Speed

- [ ] Pictures in place of frames that are off screen or tiny
- [ ] Screenshot service for thumbnails and those pictures
- [ ] Hold 60 fps with 300 frames on a page

## Step 4: port Sunup in

- [ ] Sunup's web app opens in Matter and its screens show on the canvas
- [ ] Fix whatever a real project breaks
- [ ] Mock data and mock network handlers (`matter/fixtures/`)

## Step 5: MCP and agents (local)

- [ ] Every UI action goes through one command registry
- [ ] MCP server generated from that registry, served by the desktop app
- [ ] Works with the editor window closed
- [ ] Agent tools: read the canvas, edit, screenshot, compare, run checks
- [ ] "Connect an agent" screen: copy-paste setup for Claude Code, Codex and others
- [ ] Agents on the canvas: name, cursor, status line, the frames they are touching
- [ ] Agent work lands as a changeset
- [ ] Review screen: before and after per frame, accept or reject each
- [ ] Checks panel: console errors, accessibility, contrast, overflow, token drift
- [ ] Activity log of what each agent did

## Versions and history

Needed as soon as edits rewrite code, so it is built alongside steps 2 to 5.

- [ ] Automatic checkpoints on a branch Matter owns
- [ ] History panel: a timeline with who changed what
- [ ] Save a named version
- [ ] Restore an earlier version
- [ ] Explorations: make one, switch between them, delete one
- [ ] Visual diff: before and after pictures of each changed frame, code diff one click away
- [ ] "Send for review": push and open a pull request with the pictures attached
- [ ] Warning when the folder has outside changes Matter did not make

## Step 6: multiplayer

- [ ] Sign up, sign in, sign out, password reset
- [ ] Account settings: name, avatar, connected GitHub
- [ ] Create and switch organizations
- [ ] Members screen: invite, roles (owner, admin, editor, commenter, viewer), remove
- [ ] Home screen: your projects, recent, search, new project
- [ ] Project settings: name, members, guests, danger zone
- [ ] Room server and a relay so others can join a project running on your machine
- [ ] "Share session" button and connection status
- [ ] Other people's cursors, selections and avatars in the top bar
- [ ] Follow someone's view
- [ ] "Sam is editing" lock while someone types in a text element
- [ ] Per-person undo
- [ ] The editor as a web app, for people joining without the desktop app
- [ ] Billing screen: plan, seats, invoices
- [ ] Self-hosting guide for the room server

## Step 7: previews and comments

- [ ] Share dialog: pinned or latest version, password, expiry, comments on or off
- [ ] Preview viewer on the web: click through the real app, no account needed
- [ ] Flow view: arrows between frames from real links
- [ ] Comment pins on elements, on the canvas and in previews
- [ ] Comment threads: reply, mention, resolve
- [ ] Comments inbox for a project
- [ ] Guests leave comments with just a name
- [ ] Handoff notes that become tasks, with the frame and a screenshot attached
- [ ] Tasks list, synced with GitHub issues
- [ ] Notifications: in app and by email

## Step 8: everything else

- [ ] `matter` command line tool, for servers and CI
- [ ] Cloud hosts: a project that stays on when your machine is off
- [ ] GitHub sync both ways
- [ ] Library browser: install a design system or single components from a registry
- [ ] Publish an organization library and prompt other projects to update
- [ ] Starter project for people with no repo
- [ ] Next.js adapter, then Astro
- [ ] Plain CSS and CSS modules, beside Tailwind
- [ ] Remote MCP with sign in, for cloud projects
- [ ] Docs site

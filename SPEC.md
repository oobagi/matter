# Matter: product and technical spec

Draft 1, 2026-12-12. Status: step 1 of the build order (a desktop app with a canvas) is built. The rest is a proposal. Open decisions are in section 12.

## 1. One line

A multiplayer canvas where people and agents design and build real apps. The canvas is a live view of a real code repo. There is no export step, because the repo is the design file.

## 2. Why this, why now

| Tool | What it gets right | Where it falls short |
| --- | --- | --- |
| Figma | Multiplayer, prototyping, polish | Expensive seats. A design is a picture of the app, so every handoff is a rewrite. |
| Penpot | Open source, free | Slow. Its MCP runs plugin code inside an open, visible browser tab, so agent runs stall and time out (our own experience). |
| pen.dev | Design file lives beside code, agents can write it | Its own JSON format, no real multiplayer. |
| Paper | Canvas renders real HTML and CSS, read/write MCP, well funded ($34M Series A) | Still its own document. Code is an export. |
| Doop | Open source (AGPL) Paper alternative, multiplayer, MCP built in | Same model as Paper: frames are stored HTML, not your repo. |
| Onlook | Visually edits real React + Tailwind code | Runs projects in hosted sandboxes. Closest to our core idea, so study it closely. |

The gap: nobody combines all four of these.

1. The repo is the design file.
2. True multiplayer for people and agents.
3. Design systems and tokens as first-class objects.
4. An MCP that can do everything a person can.

Be honest about the market: it is crowded and Paper has real money. Matter only wins if "the repo is the file" is the whole identity. A nicer HTML canvas with an export button loses.

## 3. Principles

1. **Code is the source of truth.** Matter never keeps a second copy of the design. Canvas-only data (frame positions, notes) lives in a small sidecar folder in the same repo.
2. **One command layer.** Every action is a named command with a schema and a permission check. The UI, the MCP and the CLI all call the same commands. Agent parity is structural, not a promise.
3. **The browser is the renderer.** Frames are real DOM. We do not rebuild CSS layout.
4. **Headless first.** Every command works with no browser tab open.
5. **Lightweight.** The editor is a static single-page app. No per-user server by default.
6. **Agents are users.** They have identity, permissions, presence, attribution and undo.

## 4. Core decisions

### 4.1 What a project is

A project is a git repo. Matter adds one folder:

```
my-app/
  src/                      the real app
  matter/
    canvas.json             frame positions today; pages, sections and notes later
    frames/*.frames.tsx     frames: a component or route + props + mock data + viewport + mode
    setup.ts                imported by every frame first: global CSS and providers
    tokens/*.tokens.json    design tokens (DTCG format)
    fixtures/               mock data and mock network handlers
    matter.config.ts        adapter, entry points, library registries
```

A **frame** is the unit on the canvas. It is defined in code: "render this component (or this route) with these props, this mock data, at this viewport, in this token mode." This is the same idea as a Storybook story, so we stay compatible with Component Story Format where it is cheap, and existing stories load as frames.

There is no separate mockup format. Drawing a box on an empty frame inserts a `<div>` into a scratch component file. Promoting a mock to a real component is moving a file.

### 4.2 Stack target: one framework first, behind an adapter

**v1 renders React + Tailwind, bundled with Vite.** Nothing else.

- It is what agents write best and what most real apps use.
- The component ecosystem (shadcn-style registries) is already there, so the library is not empty on day one.
- Visual editing needs a compiler plugin that maps each DOM node back to its exact place in source. That work is per framework, so supporting "everything" on day one means doing nothing well.

Why not Astro only: it is a great fit for content sites, a weak fit for apps, and "build real apps" is the pitch. Why not plain HTML/CSS/JS: that is what Paper and Doop do, and it brings back the export step.

The framework sits behind an **adapter** (compiler plugin + frame server + codemods). Planned order: Vite React, then Next.js, then Astro, then Svelte/Vue if there is demand. Styling adapter order: Tailwind, then plain CSS and CSS modules.

### 4.3 Rendering the canvas (and the Rust question)

**Do not write a renderer in Rust.** A custom Rust/WebGPU renderer only makes sense when you own the scene graph, like Figma. Ours is real DOM, and no custom engine will match browser CSS. Performance comes from how we manage frames, not from the language.

How the canvas works:

- **World layer:** one element moved with a GPU transform for pan and zoom. Frames are its children.
- **Frames:** each is an iframe on a separate sandboxed origin (user code is untrusted). Real iframes are needed so media queries and viewport units behave.
- **Frame runtime:** a tiny script inside each frame. It maps DOM nodes to source IDs, reports element boxes, answers hit tests, and applies optimistic style changes. It talks to the editor over `postMessage`.
- **Overlay layer:** selection boxes, handles, guides, measurements, cursors and comment pins are drawn by the editor above the frames in screen space, on one canvas element. Nothing is injected into user markup.
- **Virtualization:** only frames in or near the viewport are live. A hard cap (start at 16) limits live iframes.
- **Level of detail:** frames that are off screen or tiny at the current zoom are swapped for cached bitmaps. Bitmaps come from the screenshot service (4.9). Chrome's new HTML-in-Canvas API may let us snapshot in the client later; treat it as an optional speedup, check its status before relying on it.

Where Rust does help: use existing Rust-built packages for parsing and transforms (oxc or swc for JSX, Lightning CSS), and Tauri for a desktop shell later. Use them as dependencies. Write TypeScript.

Performance targets (proposed):

- Pan and zoom at 60 fps with 300 frames on a page.
- Local edit to pixels under 100 ms. Edit to a collaborator's screen under 250 ms.
- Cursor latency under 100 ms.
- Editor cold open under 2 s. Editor bundle under 400 KB gzipped before frames load.

### 4.4 From a visual edit to a code change

This is the hard part and the moat. Build it first.

1. **Source IDs.** The adapter's compiler plugin stamps each JSX element with a stable ID that maps to file and AST node. Dev only, never shipped to production.
2. **Ops.** Every edit is a small semantic operation: `setClass`, `setText`, `setProp`, `insertNode`, `moveNode`, `deleteNode`, `wrapNode`, `extractComponent`, `setToken`, `createFrame`, `moveFrame`. People and agents use the same ops.
3. **Optimistic apply.** While dragging, the frame runtime changes the live DOM directly for instant feedback.
4. **Commit.** On release, the op engine rewrites the source with a minimal AST edit that keeps formatting. Hot reload then confirms the real result for everyone.
5. **Undo** is the inverse op, per user, and one agent turn is one undo step.

Rules that keep this sane:

- Layout inside a frame is always flex or grid (like Figma auto layout). No free absolute dragging inside components. Frames themselves sit freely on the canvas.
- Editing an element produced by a loop or a shared component edits the template, and the UI says so ("this changes 12 places").
- Three edit levels by how the style is written: static classes get direct edits; variant systems (like `cva`) get edits to the variant; anything dynamic falls back to **agent edit**, where the op plus the element context is handed to an agent to write the change. The user never hits a dead end.

### 4.5 Where frontend stops and backend starts

**Matter renders anything that runs in a browser. Everything else in the repo is just files.**

- Components get data through props. Frames supply fixtures. Route frames can mock the network with handlers in `matter/fixtures/`.
- A frame can flip to **live data** when the project runs against a real dev server with real env.
- Matter does not run, deploy or visualize backends in v1.
- **Handoff is a task, not an export.** Pin a note on a frame ("wire this form to createLead") and it becomes a task with the frame, element IDs, screenshot and expected data shape attached. Any agent can pull it over MCP, and it can sync to GitHub issues. Because the design is already in the repo, the backend agent edits the same files and the canvas updates live.

Agents are free to write backend code in the repo. Matter just does not pretend to design it.

### 4.6 Where the project runs: the workspace host

Something has to own the files and run the dev server. Call it the **host**. One protocol, two kinds:

- **Local host:** `npx matter` inside any supported repo. It starts the frame server, watches files, applies ops to disk and serves a local MCP. This is the "point it at a real project" mode. Compute cost to us: zero.
- **Cloud host:** the same process in a hosted sandbox that sleeps when idle. Always on, good for teams, clients and agents working while you are away. Costs money per active hour.

Edits made outside Matter (Claude Code or Codex editing files directly, or you in your editor) reach the canvas through the host's file watcher. So every coding agent works with Matter on day one, with no integration.

**Decided 2026-12-13: the first product is a desktop app, and the app is the local host.** Open a project folder and it runs the frame server, watches files, applies ops to disk and serves the local MCP. The `npx matter` CLI comes later for headless and server use. Cloud hosts come after that. In multiplayer every person in the desktop app runs their own host on their own copy of the repo, and the room keeps the copies identical (4.7).

**Shell: Electron, not Tauri.** Frames must render in the same engine on every machine, and Electron ships Chromium. Tauri uses the system webview (the Safari engine on a Mac), so designs would look different per platform. The host also needs Node to run Vite, which Electron includes and Tauri would need bundled as a side process. The cost is a bigger download.

### 4.7 Realtime and multiplayer

Split the system by what the data needs:

| Data | Needs | Where |
| --- | --- | --- |
| Cursors, selections, viewports, follow mode, agent status | Fast, throwaway | Room server (WebSocket) |
| Ops and canvas changes | Ordered, fanned out, applied once | Room server orders them, every participant's host applies them |
| Files | Durable, mergeable, identical for everyone in a room | Each participant's disk + git. The room holds the changes since the last commit. |
| Users, orgs, projects, roles, comments, tasks, share links, audit log | Transactional, reactive, queryable | Convex |
| Assets, snapshots, preview builds | Blob storage | Object storage (R2) |

- **Sync the edits, not the pixels (decided direction, 2026-12-13).** Nobody streams frames from someone else's machine; that is laggy and dies when that person closes their laptop. This is the same shape as Figma: the server holds the truth and every client draws it for itself.
  - Each person in the desktop app has the repo on their own disk and runs the frames on their own machine. Rendering is always local, so it is never laggy.
  - An edit is a small message. The room gives it a place in line and sends it to everyone. Each host applies it to its own files, and its own hot reload shows the result.
  - The room keeps every change made since the last commit, so someone who joins late catches up, and the project does not depend on any one person staying online.
  - Edits from outside Matter (an agent or a code editor changing a file) are picked up by that person's file watcher and sent through the room as a file patch, in the same line as everything else.
  - If a copy drifts (a patch does not apply, or a file differs from the room's), that host resets the file to the room's version. The room always wins.
  - People with nothing installed (a browser, a client, a guest) are served by a **cloud host**: the same host process on a server, joined to the room like anyone else. That costs compute, so it is part of the paid plan.
- **Room server:** one Cloudflare Durable Object per project branch. It holds the sockets, orders ops, keeps the changes since the last commit and relays presence.
- **Convex is the control plane, not the cursor pipe.** It is a great fit for accounts, permissions, comments and anything list-shaped that should update live. Pointer-rate streams and op ordering are a poor fit for a transactional database on cost and latency. This is a judgment call, not benchmarked yet.
- **No CRDT in v1.** Design edits are ops, not keystrokes. The room gives them one order and the last write wins per property, which is how Figma works. Text editing on canvas takes a short soft lock per element ("Sam is editing"). Add a CRDT only when we ship a shared code editor.

### 4.8 Design systems, tokens and modes

- **Tokens** live in `matter/tokens/` in the DTCG JSON format. A build step turns them into CSS variables and the Tailwind theme. Editing a token in the UI is the `setToken` op on that file.
- **Modes** (light, dark, brand, density) are token sets switched by a data attribute. Mode is a per-frame setting, so the same screen can sit on the canvas in light and dark side by side. A toolbar toggle flips the whole page.
- **Components** are files in the repo. A small metadata block gives the canvas their variants and prop controls.
- **Libraries** use the shadcn registry format. "Pick a prebuilt design system" means installing a registry plus a token set. Components are copied into the repo, so the team owns them. The existing registry ecosystem is the launch catalog.
- **Org libraries:** an org publishes its own registry from a project. Other projects install it and get update prompts.
- **Token drift check:** flag hardcoded colors, sizes and spacing that should be tokens. Runs for people and agents.

### 4.9 Prototypes, previews and comments

- **A prototype is the app.** Links between screens are real router links running against fixtures. A flow view draws arrows between frames from those links.
- **Preview links:** a build of a chosen version, uploaded and served at a share URL. Options: pinned version or follows latest, password, expiry, comments on or off. Viewers need no account and no seat.
- **Comments** pin to source IDs, so they survive layout changes. They work on the canvas and on preview links, and agents can read, reply and resolve them.
- **Screenshot service:** headless Chromium that renders any frame at any viewport and mode. It feeds thumbnails, level-of-detail bitmaps, agent screenshots and visual diffs. On a local host it uses the local browser.

### 4.10 The MCP

Lessons from what annoys us today: no "run arbitrary code in a browser tab" tool, no dependence on an open tab, no giant payloads.

Design rules:

- **Generated from the command layer.** If the UI can do it, a tool exists for it, with the same permission check.
- **Headless.** Works against a host with no editor open.
- **Small, composable tool set** (target about 30), not hundreds.
- **Stable IDs** for frames, elements, components and tokens.
- **Token-efficient reads:** compact trees with `depth`, paging and field selection.
- **Safe writes:** atomic batches, `dry_run`, idempotency keys, `expected_version`, and the result returns the diff plus check results.
- **Agents see their work:** `screenshot` and `compare` are core tools.
- **Two transports:** remote HTTP with OAuth for cloud projects, local via the CLI for local projects.

Tool groups (names are placeholders):

| Group | Tools |
| --- | --- |
| Context | `get_context` (what the person has selected and is looking at), `get_project`, `get_canvas`, `get_frame`, `get_element`, `search` |
| Code | `read_file`, `edit_file`, `apply_ops` (the same ops as the UI) |
| Canvas | `create_frame`, `update_frame`, `arrange`, `set_pages`, `add_note` |
| Design system | `get_tokens`, `set_tokens`, `list_components`, `install_component`, `list_libraries` |
| See and verify | `screenshot`, `compare`, `check` (console errors, accessibility, contrast, overflow, token drift) |
| Collaborate | `set_status`, `list_comments`, `reply_comment`, `resolve_comment`, `list_tasks`, `update_task` |
| Versions | `list_versions`, `save_version`, `create_changeset`, `submit_changeset` |
| Admin | `list_projects`, `create_project`, `manage_members`, `create_share_link` |

Agent behavior on the canvas:

- An agent shows up with a name, a cursor and a status line, and the frames it is touching are marked.
- By default agent work lands in a **changeset** (a light branch) that a person accepts or rejects per frame. Trusted agents can be set to write directly.
- An agent acts as the person who connected it. Its scopes can only be narrower than that person's.
- Agents with repo access can skip the file tools and edit files directly. The MCP then adds what they lack: eyes, canvas, selection context, comments and the design system.

### 4.11 Accounts, orgs and permissions

- **User** belongs to one or more **Organizations**.
- **Organization** owns billing, members, shared libraries and **Projects**.
- **Project** is one repo plus its host, branches, pages, share links, comments and tasks.
- **Home** is a project browser like Figma's file browser: your projects, ones shared with you, recents, search. A shared project is a linked git remote. Opening one in the desktop app clones it, installs its dependencies and joins its room, with no terminal. Sharing is an invite or a link.
- **Roles:** owner, admin, editor, commenter, viewer. **Guests** (an agency's client) are scoped to single projects and are free.
- **Agents** are principals too: either "acting as a user" (OAuth) or a project service token for CI. Every change is attributed in history.
- Teams and folders inside an org can wait.

### 4.12 Versions, history and review

Edits rewrite real source files, so history has to be excellent. It should feel like a design tool's history, with git doing the work underneath.

| What the person sees | What happens underneath |
| --- | --- |
| Every edit saves instantly | The file on disk is rewritten |
| Undo and redo | The inverse op is applied |
| Automatic checkpoints | Commits on a working branch that Matter owns. It never commits to the default branch. |
| "Save version" with a name | A tag |
| "Exploration" | A branch, with its own copy of the files |
| "Send for review" | Push the branch and open a pull request |

- **Visual diff.** A change is shown as before and after pictures of each frame it touched, side by side. The code diff is one click away. The same pictures go on the pull request.
- **Leave other work alone.** If the folder already has uncommitted changes that Matter did not make, Matter never commits them.
- **Agent work is a proposal.** It lands as a changeset that a person accepts or rejects per frame, unless that agent is trusted to write directly.
- GitHub sync runs both ways.

In multiplayer:

- Everyone in a room has the same files. Edits get one order from the room and are applied on every copy (4.7). Nobody merges while designing.
- Undo is per person. If someone else has since changed the same thing, the undo is skipped and Matter says so.
- A checkpoint records everyone who contributed to it.
- Each exploration is its own room on its own branch.
- A checkpoint is a commit pushed to the project's remote, so the remote is the durable copy and the room only ever holds a small tail of changes.
- A folder opened straight from disk, not through a shared project, is solo. That is ordinary git: separate branches, merged through a pull request. The app must make the difference obvious.
- An edit from outside (an agent or a code editor changing a file mid-session) can collide with a live edit. Matter re-applies the edit against the new file. If it cannot, the edit visibly reverts.

## 5. Architecture at a glance

| Piece | Tech | Runs |
| --- | --- | --- |
| Editor | Vite + React single-page app, canvas overlay | Electron desktop app first, the same code as a web app for hosted multiplayer later |
| Frame runtime | Small vanilla TS script | Inside each frame iframe |
| Adapter | Vite plugin (source IDs, frame server) | In the host |
| Op engine | TypeScript over oxc/swc and Lightning CSS | In the host |
| Host | Node process | Inside the desktop app first, then a CLI (`matter`), then a cloud sandbox |
| Room server | Cloudflare Durable Objects, WebSockets | Cloudflare |
| Control plane | Convex | Convex |
| Blobs | R2 | Cloudflare |
| Screenshot service | Headless Chromium | Local browser, or hosted browser rendering |
| MCP | Generated from the command registry | Local via CLI, remote on Workers with OAuth |
| Auth | Provider with orgs and MCP-ready OAuth (pick during build) | Hosted |

## 6. What v1 does not do

- Vector illustration, pen tool artwork, photo editing. Import SVG and images instead.
- Frameworks other than React + Tailwind.
- Running or deploying backends.
- A shared code editor with live typing. Use your own editor; changes sync through the host.
- Native mobile frames (React Native). Worth a later look given Expo.
- Figma import. "Paste from Figma" is a strong later feature.

## 7. Build order

Each step is usable on its own. No dates until the spike is done.

1. **Desktop app with a canvas.** Electron shell. Open a project folder, see its frames on a canvas, pan and zoom. Tested on a small sample app kept in this repo.
2. **The edit loop.** Click an element, change it, and the source file is rewritten with a clean diff: source IDs, frame runtime and five ops (`setClass`, `setText`, `insertNode`, `moveNode`, `deleteNode`). This is the riskiest part of the whole product. If an edit cannot produce a clean diff in under 100 ms, stop and rethink before building more.
3. **Design tools.** Layers and design panels, tokens and modes, virtualization and snapshots.
4. **Port Sunup in.** Sunup's web app (Vite + React + Tailwind 4, private repo) becomes the first real project designed in Matter. From here we are our own first user.
5. **MCP, local.** Command registry, generated tools, screenshots, checks.
6. **Multiplayer.** Accounts, orgs, a project browser, room server, presence, and file sync between everyone's copies.
7. **Previews and comments.** Share links, guest comments, tasks.
8. **CLI, cloud hosts, GitHub sync, libraries, Next.js adapter.**

## 8. Risks

- **Real code is messy.** Dynamic classes, variant helpers and mapped lists make "where does this style come from" hard. The three edit levels in 4.4 are the answer, and the spike exists to test it.
- **Untrusted code.** Frames run user code. Separate sandboxed origins, strict message contracts, and care with exposing local dev servers through a relay.
- **Iframe weight.** Many live frames cost memory. Virtualization, the live cap and bitmaps handle it; measure early.
- **Cloud cost.** Sandboxes are the one piece that scales with usage. Local-first keeps it optional.
- **Keeping copies identical.** Multiplayer depends on every person's files matching the room's. Different installed dependencies, a failed patch or a stray local edit can make copies drift. The room's version always wins and the lockfile is synced like any file, but this needs heavy testing before it ships.
- **Market.** Crowded and funded. Hold the line on "the repo is the file."

## 9. Open source and business model (decided 2026-12-13)

- **Matter is open source** under AGPL-3.0. Everything is self-hostable, including multiplayer and the MCP.
- **What we sell:** hosted multiplayer. The free hosted tier has every feature, single player only.
- **Self-hosters** can run their own multiplayer rooms at no charge.
- **The MCP is free** on every tier and in self-hosted installs.
- Viewers, commenters and guests are free. Bring your own agent, no inference markup. Numbers later.

## 10. Success checks for the first real project

- Open an existing Vite React + Tailwind repo and see its screens on a canvas in under a minute.
- Change spacing, color and copy visually and get a diff a careful engineer would have written.
- An agent, with no tab open, adds a screen, checks its own screenshot in light and dark, and leaves a changeset.
- Two people and one agent work on the same page at once without stepping on each other.
- A client opens a link, clicks through the flow and leaves a comment, with no account.

## 11. Sources checked (2026-12-12)

- Paper: https://paper.design/llms.txt
- Doop: https://github.com/doop-design/doop
- Onlook: https://github.com/onlook-dev/onlook
- pen.dev overview: https://www.thoughtworks.com/radar/tools/pencil
- HTML-in-Canvas: https://developer.chrome.com/blog/html-in-canvas

Not verified: pen.dev pricing (sources conflict), Chrome's HTML-in-Canvas stable status (sources conflict), Convex limits for pointer-rate data.

## 12. Open questions

1. ~~Local first or cloud first?~~ Decided: local first, as a desktop app (4.6).
2. ~~Open source?~~ Decided: yes, see section 9.
3. **Built-in agent or bring your own?** Recommendation: bring your own over MCP in v1. A hosted agent adds inference cost and support load.
4. ~~Desktop app timing.~~ Decided: the desktop app is the first product (4.6).
5. **People with no repo.** Designers who start from nothing need a one-click starter project. Recommendation: one starter template on a cloud host, after local works.

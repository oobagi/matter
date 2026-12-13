# Matter: what is left to build

In build order. The [spec](SPEC.md) has the detail. A box is ticked when the feature works on a real project, not just the sample app.

The MVP is single player: one person and their agents, on their own repo, in the desktop app. Team features come after it.

## Built

- [x] Desktop app that opens a Vite + React project and shows its frames live on a canvas
- [x] Pan, zoom, select, drag with snap guides, layout saved to the project
- [x] Welcome screen, frame list, Move and Hand tools

## MVP

### 1. The edit loop (next)

Click an element, change it, the code is rewritten. Nothing else starts until this is solid.

- [ ] Every element in a frame maps back to its file and line
- [ ] Hover and click to select an element inside a frame, and step up to its parents
- [ ] Edit text in place
- [ ] Design panel for the selected element: layout, spacing, size, type, color, border, radius
- [ ] Insert, move and delete elements
- [ ] The source file is rewritten as a clean diff, in under 100 ms
- [ ] Undo and redo
- [ ] When a style cannot be edited directly, hand the change to an agent instead of failing

### 2. Agents

- [ ] An agent can read what is selected: the frame, the element, the file and line
- [ ] An agent can take a screenshot of any frame
- [ ] MCP server built from the same commands the UI uses, working with the window closed
- [ ] Agent cursors: each agent shows on the canvas with a name, a cursor on the element it is working on, and a status line
- [ ] Agent changes show as before and after per frame, to accept or reject

### 3. Port Sunup in

- [ ] "Add Matter to this project": find components and routes, write the first frames
- [ ] Mock data for frames
- [ ] Clear errors when a project or a frame fails to start
- [ ] Fix whatever real code breaks in steps 1 and 2

### 4. Canvas

- [ ] New frame from a component or a route
- [ ] Resize a frame, with device presets
- [ ] Duplicate, rename and delete a frame
- [ ] Select and move several frames at once
- [ ] Use mode: click into a frame and use it like the real app
- [ ] Light and dark per frame
- [ ] Pages, to split a project into several canvases
- [ ] Sections, to group frames under a title
- [ ] Notes on the canvas

### 5. Design system

- [ ] Layers tree for the selected frame
- [ ] Components list: search, drag onto a frame, edit props and variants
- [ ] Assets list: images and icons in the project, drag onto a frame
- [ ] Tokens panel with modes (light, dark)
- [ ] Pick a token for any value in the design panel

### 6. History

Git does the work underneath. The person never has to touch it.

- [ ] Automatic checkpoints on a branch Matter owns
- [ ] History list with restore
- [ ] Before and after pictures of each changed frame
- [ ] Send for review: open a pull request

### 7. App

- [ ] Settings screen
- [ ] Keyboard shortcuts sheet
- [ ] Installers for Mac and Windows, with auto update

## After the MVP

### Multiplayer (the paid part)

Everyone has the project on their own machine and draws it themselves. Only the edits travel, so nothing is streamed and nothing lags.

- [ ] Sign in, organizations, members and roles
- [ ] Home screen like Figma's file browser: your projects, shared with you, recents, search
- [ ] Share a project by invite or link
- [ ] Open a shared project in one click: Matter clones it, installs it and joins
- [ ] Live sync: every edit reaches everyone's copy in the same order, and late joiners catch up
- [ ] A copy that drifts resets itself to the shared version
- [ ] Live cursors and selections
- [ ] Open a project in a browser with nothing installed (it runs on a cloud machine)
- [ ] Billing

### Sharing with clients

- [ ] Share link to a running preview, no account needed
- [ ] Comments pinned to elements, on the canvas and in the preview

### Later

- [ ] Command line tool and cloud-hosted projects
- [ ] GitHub sync both ways
- [ ] Install a design system from a registry
- [ ] Next.js support

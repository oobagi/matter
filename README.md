# Matter

A canvas where people and agents design and build real apps.

The canvas is a live view of a real code repo. Every frame you see is your actual component or screen, rendered by the browser engine. There is no export step, because the repo is the design file.

![The Matter canvas showing the sample app's frames](docs/canvas.png)

## Status

Early. Step 1 of the [plan](SPEC.md#7-build-order) works today:

- A desktop app that opens a Vite + React project folder.
- Every frame in the project shows on an infinite canvas, live. Edit the code and the frame updates.
- Pan, zoom, select, and drag frames around. Frames snap into line with each other as you drag. The layout is saved to the project.

Not built yet: editing a design visually, design tokens, the MCP server, multiplayer, and share links. The [spec](SPEC.md) covers all of it, and the [plan](PLAN.md) lists what is left.

## Try it

You need Node 24 or newer and pnpm 11.

```sh
pnpm install
MATTER_OPEN_PROJECT=examples/sample-app pnpm dev
```

Or run `pnpm dev` and pick a folder with **Open folder…**.

| To do this | Do this |
| --- | --- |
| Pan | Scroll, or hold Space and drag, or drag with the middle mouse button |
| Switch to the hand tool, which pans on a plain drag | H |
| Switch back to the move tool | V |
| Zoom | Pinch, or hold Cmd (Ctrl on Windows and Linux) and scroll |
| Zoom to fit | Shift+1 |
| Zoom to the selected frame | Shift+2 |
| Zoom to 100% | Cmd+0 |
| Move a frame | Drag it. Guides show what it lines up with |

## Put your own project on the canvas

Matter works with projects that use Vite 6 or newer and React. Add a frames file anywhere under `matter/frames/`:

```tsx
// matter/frames/sign-in.frames.tsx
import { SignIn } from "../../src/screens/sign-in";

export default { title: "Sign in" };

export const Desktop = {
  viewport: { width: 1280, height: 800 },
  render: () => <SignIn />,
};

export const Mobile = {
  viewport: { width: 390, height: 844 },
  render: () => <SignIn />,
};
```

Each named export is one frame. It can be an object with a `render` function, or a plain component.

If your app needs global CSS or providers, add `matter/setup.ts`. Every frame imports it first:

```ts
// matter/setup.ts
import "../src/index.css";
```

Matter adds one more file when you first move a frame: `matter/canvas.json`, which stores where frames sit. Commit the whole `matter/` folder. It is part of your project.

## How it is put together

```
apps/desktop        The desktop app (Electron).
packages/protocol   Commands, events and data shapes shared by everything.
packages/host       Opens a project, finds its frames, runs its dev server.
examples/sample-app A small app used to develop and test Matter.
```

Three parts run when a project is open:

1. **The editor window** draws the canvas. It has no access to files or the system.
2. **The host** runs in its own process. It reads the project, starts the project's own Vite dev server with one extra plugin, and watches for changes. It knows nothing about Electron, so the same code can later run behind a CLI or in the cloud.
3. **Frames** are pages served by that dev server, shown in sandboxed iframes on a separate origin from the editor.

Everything the editor can do is a named command with a schema, in [`packages/protocol`](packages/protocol/src/commands.ts). The MCP server will be generated from the same list, so agents will be able to do exactly what people can.

## Security

Opening a project in Matter starts that project's dev server, which runs its build config and plugins on your machine, the same as running `vite` in it yourself. Only open projects you trust.

Inside the app, project code is treated as untrusted. Frames run in sandboxed iframes on their own origin, cannot reach the editor or the system, cannot open windows or ask for permissions, and may only load pages from the local frame server. The frame server listens on `127.0.0.1` only.

## Development

```sh
pnpm check       # typecheck, lint, unit and integration tests
pnpm test:e2e    # builds the app, launches it, and tests it end to end
```

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Open source

Matter is licensed under [AGPL-3.0](LICENSE). Everything is self-hostable, including multiplayer and the MCP once they exist. The hosted service will sell multiplayer; its free tier will have every feature for single-player use.

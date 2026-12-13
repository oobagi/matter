# Contributing

Matter is early. Read [SPEC.md](SPEC.md) first: it says what we are building, in what order, and why.

## Setup

You need Node 24 or newer and pnpm 11.

```sh
pnpm install
pnpm dev          # run the desktop app
pnpm check        # typecheck, lint and unit tests
pnpm test:e2e     # build the app, launch it, and test it end to end
```

To open the sample project as soon as the app starts:

```sh
MATTER_OPEN_PROJECT=examples/sample-app pnpm dev
```

## Ground rules

- **One command layer.** Anything a person can do in the app must be a command in `packages/protocol/src/commands.ts`, with a schema. The UI calls commands. It never reaches around them.
- **The host never runs project code to learn about it.** It reads source files. Only the project's own dev server executes them, and only inside frames.
- **The editor window gets no file or shell access.** New abilities go through a named function in the preload script, checked in the main process.
- **No secrets in the repo.** No keys, tokens, or `.env` files. If a feature needs one, it reads it from the environment at run time.
- **Tests come with the change.** Pure logic gets unit tests. Anything that touches a real project gets an integration test against `examples/sample-app`.
- **Plain words** in the UI, in errors, and in docs.

## Pull requests

Keep each pull request to one change. Run `pnpm check` and `pnpm test:e2e` before you open it, and say what you tested.

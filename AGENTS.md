# AGENTS.md

## Project instructions

- Read [docs/architecture.md](docs/architecture.md) before implementing edits to
  Tonverk data. Route every mutation through the shared change-set and
  verification mechanism.
- Preserve compatibility with Tonverk OS 1.5.2. Project database writes require
  RocksDB 10.4.2. See [README.md](README.md) for SD card safety and the active
  project reload procedure.
- Run commands from the repository root. Use `bun start` to launch the app,
  `bun run dev` to launch it with live UI updates, `bun run test` for the UI and
  Rust tests, and `bun run lint` for lint checks.
- `version` in `package.json` is the only version number. Add user-facing
  changes to [CHANGELOG.md](CHANGELOG.md) under Unreleased.

## Design canvas

For design work, read [design/canvas/CANVAS.md](design/canvas/CANVAS.md).
Use Open Artifacts directly in `design/canvas/`. Skip the Claude `/canvas`
sync workflow unless explicitly requested.

## Shared development standards

For development tasks, follow Lokua's agent-context defaults. Project
instructions always take precedence.

1. Reuse any agent-context guides already loaded for this task.
2. Check for a local agent-context checkout at any path already specified in
   your instructions, then at `~/code/agent-context/`. If one exists, use it
   exclusively. Never contact GitHub for these guides, even to check for updates
   or fill in missing files.
3. Only if there's no local checkout, use the `main` branch of
   `https://github.com/Lokua/agent-context` with existing access.
4. Follow `CONTEXT.md` at the root of that checkout or repository. Resolve its
   links from the same source. If unavailable, mention it once and continue with
   the project's instructions.

# Tonverk Project Manager

![The sample pool, with the patterns and tracks that use the selected sample](docs/screenshots/screen.png)

This project targets **Tonverk OS 1.5.2**. Other firmware versions may work,
but compatibility is not guaranteed. Project database writes require
**RocksDB 10.4.2**, the version used by Tonverk OS 1.5.2.

## Disclaimer

This is a personal project with no affiliation with Elektron. **Use at your
own risk.** Work on a copy of your SD card and keep an untouched backup.

## Reloading the Active Project

Tonverk keeps a separate copy of the active project in `.system/active_project`
on the SD card. If you edit the saved project in `User/Projects`, **reload it
on Tonverk for the changes to take effect**.

Load a different project, then load the edited project again. If prompted,
decline to save the active copy over the edited project. Save any unsaved
work under a different name first.

## Running the App

This is pre-v1 software and there are no ready-made downloads yet. They are on
the [roadmap](docs/roadmap.md). For now, you need to build the app yourself.

You need:

- A Mac with macOS 14.5 or later. The app doesn't run on Windows or Linux.
- Xcode Command Line Tools. Install them with `xcode-select --install`.
- [Rust](https://rustup.rs) 1.89 or later.
- [Bun](https://bun.sh).

Then, from the project root:

```sh
bun install
bun start
```

The first start compiles RocksDB, so it can take several minutes.

Run `bun run clear-cache` to forget the last SD card folder and project.

## Development

Run `bun run dev` to work on the app. Edits in `src/` appear in the open
window. Edits in `native/` need a restart.

- `bun run test` runs the UI and Rust tests.
- `bun run lint` runs the lint checks.
- `bun run build` builds the app without opening it.

## Prior Art

Shout-out to @romainguerif for [tonverk-merger](https://github.com/romainguerif/tonverk-merger)
and for reverse-engineering and documenting the Tonverk project format.

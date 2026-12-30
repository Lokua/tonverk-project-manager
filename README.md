# Tonverk Project Manager

A desktop app for organizing Elektron
[Tonverk](https://www.elektron.se/explore/tonverk) projects on your computer.
Open a copy of your SD card to see what's in each project, rearrange its
patterns and tracks, and manage its sample and wavetable slots. You can review
every change before saving it back to the project.

<p>
  <img src="docs/screenshots/patterns-light.png" alt="Patterns in light mode with A03 selected" width="50%"><img src="docs/screenshots/pools-light.png" alt="Pools in light mode with slot 8 selected" width="50%">
</p>

<p>
  <sub><strong>Light theme.</strong> Patterns (left) shows A03 and its tracks. Pools (right) shows slot 8 (<code>bd-rny.wav</code>), its waveform, and where the sample is used.</sub>
</p>

<p>
  <img src="docs/screenshots/patterns-dark.png" alt="Patterns in dark mode with A03 selected" width="50%"><img src="docs/screenshots/pools-dark.png" alt="Pools in dark mode with slot 8 selected" width="50%">
</p>

<p>
  <sub><strong>Dark theme.</strong> The same pattern and sample are selected in Patterns and Pools.</sub>
</p>

This project targets **Tonverk OS 1.5.2**. Other firmware versions may work, but
compatibility is not guaranteed. Project database writes require **RocksDB
10.4.2**, the version used by Tonverk OS 1.5.2.

## Disclaimer

This is a personal project with no affiliation with Elektron. **Use at your own
risk.** Work on a copy of your SD card and keep an untouched backup.

The app doesn't stop you from editing projects directly on the card, but you
shouldn't. If the card is removed or loses power during a save, the project
could be damaged.

## Features

**Patterns**

- See every pattern in a bank, with its tempo and which tracks have trigs.
- Move, swap, copy and clear patterns across banks. Songs follow moved patterns.
- Rename patterns and set their BPM.
- Swap audio tracks within a pattern, or move them to another pattern.
- Clear a whole pattern or track, only its sequence, or only its sounds.
- See the samples and wavetables each track uses.

**Samples and wavetables**

- Browse the sample pool, internal samples and wavetables.
- See which patterns and tracks use a file, including in other projects.
- Find used, unused, missing and empty slots.
- Add, replace, move, swap and clear slots. Tracks follow moved files.
- Preview samples and wavetables.

**Saving**

- Undo, redo and review every change before saving.
- Each save is verified and backs up the project first, to the app's
  [data folder](docs/architecture.md#project-writer).
- Audio files on the card are never changed.

See the [changelog](CHANGELOG.md) for what changed in each version. See the
[roadmap](docs/roadmap.md) for future plans.

## Reloading the Active Project

Tonverk keeps a separate copy of the active project in `.system/active_project`
on the SD card. If you edit the saved project in `User/Projects`, **reload it on
Tonverk for the changes to take effect**.

Load a different project, then load the edited project again. If prompted,
decline to save the active copy over the edited project. Save any unsaved work
under a different name first.

## Caveats

Some of the project format is still unconfirmed.

Check these on Tonverk after moving a track within a pattern:

- **Mix compressor sidechain.** The app doesn't know where Tonverk saves the
  sidechain source for a compressor on the Mix track. If it was set to a track
  you moved, set it again.
- **Second insert on a bus.** A compressor's sidechain source follows a moved
  track. This is confirmed for a bus's first insert and inferred for its second.
- **External inputs.** An input routed to a track keeps its track number and
  doesn't follow the sound.

## Running the App

This is pre-v1 software. Download the app from the
[releases page](https://github.com/Lokua/tonverk-project-manager/releases), then
unpack it and open it. There is no installer.

- **macOS:** needs macOS 14.5 or later, on Apple silicon or Intel.
- **Windows:** experimental. Windows may warn that it doesn't recognize the app.
  Windows 10 may also need the
  [WebView2 runtime](https://developer.microsoft.com/microsoft-edge/webview2/).
- **Linux:** experimental. Needs GTK 3 and WebKitGTK 4.1. To show the app and
  its icon in your app menu, move the app to `~/.local/bin`, the `.desktop` file
  to `~/.local/share/applications` and the `.png` to `~/.local/share/icons`.

## Building From Source

You need:

- macOS, Linux or Windows.
- The build tools for your OS, listed below.
- [Rust](https://rustup.rs) 1.89 or later.
- [Bun](https://bun.sh).

Build tools:

- **macOS:** Xcode Command Line Tools. Install them with
  `xcode-select --install`.
- **Linux:** a C++ compiler, Clang, `pkg-config`, and the development packages
  for GTK 3 and WebKitGTK 4.1. On Debian or Ubuntu:
  `sudo apt install build-essential clang libclang-dev pkg-config libgtk-3-dev libwebkit2gtk-4.1-dev`
- **Windows:** Visual Studio Build Tools with the C++ workload, and
  [LLVM](https://releases.llvm.org). Windows 10 may also need the
  [WebView2 runtime](https://developer.microsoft.com/microsoft-edge/webview2/).

Then, from the project root:

```sh
bun install
bun start
```

`bun start` builds and opens the app. The first build compiles RocksDB, so it
can take several minutes. You don't need an Apple Developer account or signing
certificate for local builds.

To build without opening the app, run `bun run build`. Run the executable
directly from `target/debug/tonverk-project-manager` (add `.exe` on Windows).

Run `bun run clear-cache` to forget the last SD card folder and project.

## Development

Run `bun run dev` to work on the app. Edits in `src/frontend/` appear in the
open window. Edits in `src/backend/` need a restart.

- `bun run test` runs the UI and Rust tests.
- `bun run lint` runs the lint checks.

The app icon is drawn in `scripts/icon/draw.mjs`. After changing it, run
`bun run update-icon` on macOS to update the files in `assets/icon/`.

On macOS, run `bun run update-screenshots` with the SD card copy containing
`26Lb` already opened once in the app. To use a different copy, pass its folder
as an argument. The app captures its own window, including the macOS title bar
and shadow, without granting your terminal Screen Recording access.

See [Local Builds](docs/releasing.md#local-builds) for an optimized build.

### Design canvas

We use [Open Artifacts](https://github.com/openartifactsai/open-artifacts) to
prototype the UI. The editor and coding agents work directly on the
[design files](design/canvas/project/), so you can review changes in Git without
a separate sync step. Try ideas on **Staging** and keep approved designs on
**Current**. See the [canvas guide](design/canvas/CANVAS.md) for the artboard
and styling conventions.

On a fresh clone, ask your agent with the Open Artifacts plugin to register the
existing `design/canvas/` folder as a design in place. Git ignores the local
registration. Once registered, you can use the optional
[`oa` skill](https://github.com/Lokua/agent-context/blob/main/skills/shared/oa/SKILL.md)
to reopen this checkout’s canvas with `$oa` in Codex or `/oa` in Claude Code.

## Prior Art

- Shout-out to @romainguerif for
  [tonverk-merger](https://github.com/romainguerif/tonverk-merger) and for
  reverse-engineering and documenting the Tonverk project format.
- For other tools, see the
  ["Definitive List" of Tonverk Information, Tools & Accessories](https://www.elektronauts.com/t/definitive-list-tonverk-information-tools-accessories/251481)
  over on the Elektronauts forum.

## License

[MIT](LICENSE.txt) © Steinmetz Electronics LLC

Downloads also include software under other licenses, listed in
[THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt).

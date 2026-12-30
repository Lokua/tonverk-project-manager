# Changelog

All notable changes to this project are listed here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions match
`version` in [package.json](package.json).

## 0.3.0 - 2026-12-30

### Added

- Settings remembers your System, Light, or Dark theme. Open it with the gear
  button, Command+, on macOS, or Ctrl+, on Windows and Linux. On macOS, it is
  also available in the app menu, and the native window follows the chosen
  theme.
- The app has an icon on macOS, Windows and Linux. The Linux download includes a
  desktop entry for app menus and Wayland.
- `bun run update-screenshots` regenerates the README screenshots on macOS
  without Screen Recording access.
- The project is now available under the [MIT License](LICENSE.txt). Downloads
  include the license and
  [notices for third-party software](THIRD-PARTY-NOTICES.txt).

### Changed

- In light mode, hovered, selected, and target pattern rows use lighter
  highlights so trigs stand out. Pool and file lists also use lighter row
  highlights.
- The README and release guide now explain how to build and run the app locally
  without signing credentials.
- The README shows Patterns and Pools side by side in both themes.

## 0.2.0 - 2026-12-23

### Added

- Ready-made apps for macOS, Windows and Linux. The Mac app is signed and
  notarized, and needs macOS 14.5 or later. The Windows and Linux apps are
  experimental. They pass the automated tests, but no one has tried them by hand
  yet.

### Changed

- The Samples mode is now called Pools, since it also covers wavetables.
- Saving no longer creates temporary folders beside the project.
- Backups are kept in the app's data folder, sorted by card, project and time,
  instead of in hidden folders beside each project.
- Projects on an external drive or SD card can now be edited directly on macOS.
  Working on a copy is still strongly recommended.
- Track cells in the pattern grid are brighter in the dark theme, and tracks
  with a sound are easier to tell from empty ones.

### Fixed

- The highest notes of the factory waveform instruments, such as Pure Saw, now
  load in the preview instead of showing "Decoding failed".
- Projects open on SD cards where macOS has added its hidden `._` files.
- **Windows:** release builds no longer open a console window, run without the
  Microsoft C++ redistributable, and keep browser data in the app's data folder
  instead of beside the app.

## 0.1.0 - 2026-12-22

First version, for Tonverk OS 1.5.2. Edits still need testing on hardware. See
the [caveats](README.md#caveats).

### Added

- Open a copy of a Tonverk SD card and switch between its projects. The app
  reopens the last one you used.
- **Samples:** browse the sample pool, internal samples and wavetables, and see
  which patterns and tracks use each file, including in other projects.
- Add, replace, move, swap and clear sample and wavetable slots. Tracks and
  parameter locks follow a file when it moves.
- **Patterns:** move, swap, copy, clear and rename patterns, and set their BPM.
  Songs follow patterns when they move.
- Swap audio tracks within a pattern, or move them to another pattern. Clear a
  whole track, only its sequence or only its sound.
- **Preview:** play samples with loop and ping-pong modes, and scan wavetables
  one wave at a time at any note.
- **Saving:** undo, redo and review changes before saving. Each save backs up
  the project, verifies the result and adds to a change history in the project
  folder. Audio files are never changed.

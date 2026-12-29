# Architecture

**Only saved project data may be edited.** Sample and wavetable files and their
folders are read-only. Never import, copy, rename, move, delete, or rewrite
audio files, including during cross-project pattern transfers.

Every project mutation must go through the **shared change-set and verification
mechanism**. Editing features describe the intended changes. The shared writer
applies and verifies them.

## Write workflow

1. **Plan.** Record the expected current state and intended result for each
   affected project database entry. Include references across projects, sample
   pools, internal mappings, and wavetables.
2. **Validate.** Check that the current state still matches the plan. Stop on
   conflicts before writing. Keep a recoverable backup of affected data.
3. **Apply.** Stage the changes using RocksDB 10.4.2 for project writes.
   Preserve sample IDs unless the change set explicitly remaps them.
4. **Verify.** Reopen the staged databases and compare every key and value
   against the original plus the planned changes. Unrelated entries, including
   unknown fields, must match byte for byte. Verify affected references against
   the existing files before reporting success.

If verification fails, discard staged changes or restore any replaced data.
Report the mismatch and recovery status.

Moving a slot between banks updates its assignment and dependent pattern
references. The underlying audio stays in place.

Leave Tonverk’s active copy alone and follow the
[project reload procedure](../README.md#reloading-the-active-project).

## Frontend Layout

`src/frontend/` follows how the app works:

- `project/` is the open project and everything around it: opening, reviewing
  and saving, the bridge to the backend, and the data and unsaved edits both
  modes share.
- `patterns/` and `pools/` are the two editing modes. The pools are the sample
  pool, internal samples and wavetables.
- `player/` previews samples and wavetables.
- `shared/` holds UI parts and helpers that know nothing about projects.

The modes can use `player/`, `project/` and `shared/`, but not each other.
`player/` can use `project/` and `shared/`, and `project/` only `shared/`.

Each component has its own file, except styled-only variants, such as the ones
in `shared/Button.tsx`. When a component is split into parts that nothing else
uses, they share a folder. Its `index.ts` exports what the rest of the app may
import.

## Backend Layout

`src/backend/` runs the window and does everything that touches the disk:

- `app/` is the window, its messages to and from the UI, and what differs on
  each OS.
- `card/` finds projects and audio files on the card, and which projects use
  each file.
- `project/` reads a saved project: its database, pools, patterns and usage.
- `writer/` is the only code that changes a project.
- `settings/` is what the app remembers between launches.

## Slot Edits

The sample banks and the 127 wavetable slots are separate pools with the same
edits. Every edit is one of three operations on a saved pool:

- **Assign** a file to an empty or occupied slot. References stay as they are,
  so a pattern that already points to an empty slot starts playing the file.
- **Clear** a slot by removing its assignment. Only slots that no pattern plays
  directly can be cleared. Clear never touches pattern references, internal
  samples, or the sample mappings that Subtracks and Multi Player use.
- **Move**, which trades the contents of two slots. Moving to an empty slot is a
  swap with nothing. References follow their files, so patterns sound the same.

`src/frontend/project/edits/` keeps unsaved edits as a layout of which saved
slot's contents sit where, plus new file choices. The table, Review, Revert and
Save all derive from it. Slot 0 always means Off in both pools and can't be
edited.

Clear and Move are unavailable while a project has usage `limitations`, since a
reference the app can't read could go silent or play the wrong sample.

## Pattern Edits

Pattern P owns kit P and sequences P × 16 to P × 16 + 15. Sample mappings are
shared between patterns, so copies share them too. An empty slot has a bare kit
and no pattern record.

Pattern edits are an ordered list, because each one sees the result of those
before it. `src/frontend/project/patterns/` applies the list to a summary of the
project for display. Save sends the same list, and
`src/backend/writer/patterns.rs` applies it to the project's records after any
slot edits.

- **Move** trades two patterns. Song rows and the project's open pattern follow.
- **Copy** replaces the destination. Song rows stay where they are.
- **Clear** removes a whole pattern or track, only its trigs and locks, or only
  its sound. If the open pattern is cleared, the project opens on the first
  remaining one.
- **Move track** trades two audio tracks in one pattern. In another pattern it
  replaces the track there and leaves the old place empty. The other pattern
  can't be empty.
- **Rename** and **Set BPM** change those two fields and nothing else. Songs
  keep their own tempo.

Kit nodes, parameter locks, modulation destinations, bus sidechain sources and
song mutes all store a track number, so a track move rewrites them. Tonverk
ignores a modulation destination on another track. A move clears one that would
otherwise start working. The [README](../README.md#caveats) lists what is still
unconfirmed.

After staging, the writer replays the edits on the samples and wavetables each
track played before, and compares that with a new trace of the saved result.
Clearing only a sequence or a sound is checked record by record but not in this
trace.

Usage in Pools mode comes from the last save, so it doesn't show pattern edits
until then.

## Choosing Files

The browser for adding and replacing files lists every WAV in the open card
folder and can play any of them. The backend serves the list and the audio
read-only, and refuses paths outside the folder. It plays only files that Save
would accept.

Edits appear in the pool immediately but stay in memory until Save. The UI
derives that view from the saved pool plus the pending changes, and Save sends
those changes to the writer.

## Previewing Wavetables

The player loops one wave at the playhead and crossfades when it moves. It
follows section 5.2.5 of the Tonverk manual:

- A wave is 2048 samples unless the file name ends in `_wt` and another allowed
  size, such as `_wt512`. The wave count is the file's length divided by that.
- Tonverk plays at most 64 waves and picks evenly spaced ones from longer files.
  The manual doesn't give the exact picks, so the preview's may differ.
- The `r` suffix, as in `_wt128r`, turns interpolation off on Tonverk. The
  preview reads the size but still interpolates.

Files are decoded at their own sample rate, since resampling would change the
wave count. The packaged UI isn't a secure context, so audio worklets are
unavailable. `src/frontend/player/preview/oscillator.ts` uses looping buffers
instead.

Player settings and the editing mode are kept in `preferences.json` in the app's
[data folder](#project-writer), never on the card.

## Platforms

The app is meant to behave the same on macOS, Linux and Windows. What has to
differ lives in `src/backend/app/platform.rs` and
`src/frontend/shared/keyboard.ts`:

- Shortcuts use Command on macOS and Ctrl elsewhere, including Quit.
- macOS needs an Edit menu for copy and paste to reach the web view.
- Linux adds the web view through GTK, which Wayland requires.
- Windows turns off the browser's reload shortcuts and serves audio from
  `http://tonverk.audio_files` instead of `tonverk://audio_files`.
- Windows keeps WebView2's data in `WebView2` in the app's
  [data folder](#project-writer). The default is beside the app, which may be
  read-only.
- Each OS finds the app icon its own way. macOS reads it from the app bundle and
  Windows from the executable, where `build.rs` puts it. Linux gets it from the
  window on X11, and from the desktop entry in the download on Wayland.
- Windows builds include the C++ runtime, set in `.cargo/config.toml`, so users
  don't have to install it.

Paths stored in a project always use forward slashes.

## Project Writer

`writer::stage` works on a temporary copy of a saved ProjectV19 database. It
accepts a no-op rewrite, new sample and wavetable assignments, and slots trading
places. A cleared slot has no assignment record, like any other empty slot.

A move rewrites two kinds of references on audio tracks 1 to 8: the sample
parameter in kit presets, and parameter locks for it. This covers Single Player,
Grainer and Stretcher, including settings a track keeps for a machine it isn't
using. Subtracks and Multi Player name internal IDs through sample mappings, so
moves leave them alone. Save refuses a mapping that names a moved bank slot.
Wavetable moves rewrite the Wavefinder oscillator parameters and the Waveswarmer
parameter in the same two places. After staging, the writer traces the project
again and checks that every reference still finds its file.

RocksDB and the app's table reader independently check the result. Dropping the
verified stage removes it.

Save works the same way on every OS and creates nothing beside the project:

1. Check the project against the table opened in the editor.
2. Build and verify the new database in `Staging` in the app's data folder.
3. Copy the current project folder to the app's backups.
4. Copy the new database files into the project, next to the old ones, and
   compare each with the verified file.
5. Replace the project's `CURRENT` file, which tells RocksDB which files to use.
6. Remove the old database files. Other files in the folder stay.

A save that fails before step 5 removes the files it added and its backup. A
crash can't do that, but the project is still a complete database, either the
old one or the new one. The app won't open a project with both sets of files, so
restore the backup in that case. The next save clears `Staging`.

Backups are in `Backups/<card folder>/<project>/<UTC time>` inside the app's
data folder:

| OS      | App data folder                                          |
| ------- | -------------------------------------------------------- |
| macOS   | `~/Library/Application Support/Tonverk Project Manager/` |
| Linux   | `~/.local/share/Tonverk Project Manager/`                |
| Windows | `%LOCALAPPDATA%\Tonverk Project Manager\`                |

The app reports the backup's path after Save and never deletes backups. To
recover, close the app, move the current project aside, and copy the backup to
`User/Projects` under the original project name. Reload the saved project on
Tonverk after transferring it to the card.

Every save also adds one line to `project-manager-changes.jsonl` in the project
folder. Each JSON line records the time in UTC, the backup folder relative to
`Backups`, and each changed slot with its old file, new file, and the patterns
and tracks that played it. An empty slot is `null`, and `kind` says which pool a
slot is in. `moves` lists slots that traded places and `patterns` lists pattern
edits in order. The file is written in the stage after verification and copied
last, so it reaches the project only if the save succeeds. It is for people and
tests to read. The app never reads entries back. The tracks come from the
project as it was before the save, and `limitations` lists anything that could
not be traced.

To repeat the read-only source experiment, point `TONVERK_CARD` at the 2026.12b
backup containing 26L and 26Lb. The test rewrites each project, then separately
points E38 at E39's existing file in a temporary database. It also swaps, moves,
clears and adds slots, and checks that undoing those edits restores every
record. The pattern tests do the same for patterns and tracks, and also need the
TEST project.

```sh
TONVERK_CARD="/path/to/2026.12b" cargo test writer::tests::verify_backup -- --ignored --nocapture
```

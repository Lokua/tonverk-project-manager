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

`src/edits.ts` keeps unsaved edits as a layout of which saved slot's contents
sit where, plus new file choices. The table, Review, Revert and Save all derive
from it. Slot 0 always means Off in both pools and can't be edited.

Clear and Move are unavailable while a project has usage `limitations`, since a
reference the app can't read could go silent or play the wrong sample.

## Choosing Files

The browser for adding and replacing files lists every WAV in the open card
folder and can play any of them. The native host serves the list and the audio
read-only, and refuses paths outside the folder. It plays only files that Save
would accept.

Edits appear in the pool immediately but stay in memory until Save. The UI
derives that view from the saved pool plus the pending changes, and Save sends
those changes to the native writer.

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
unavailable. `src/preview/oscillator.ts` uses looping buffers instead.

Player settings are kept in `preferences.json` in the app's Application Support
folder, never on the card.

## Native Writer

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

Save checks the project against the table opened in the editor. It builds and
verifies a second directory beside the project and atomically exchanges the
directories. The hidden sibling then contains the previous project. The app
reports its path after Save. To recover, close the app, move the current project
aside, and rename the backup to the original project name. Reload the saved
project on Tonverk after transferring it to the card.

Every save also adds one line to `project-manager-changes.jsonl` in the project
folder. Each JSON line records the time in UTC, the backup folder, and each
changed slot with its old file, new file, and the patterns and tracks that
played it. An empty slot is `null`, and `kind` says which pool a slot is in.
`moves` lists slots that traded places. The file is written in the stage after
verification, so it reaches the project only if the save succeeds. It is for
people and tests to read. The app never reads entries back. The tracks come from
the project as it was before the save, and `limitations` lists anything that
could not be traced.

To repeat the read-only source experiment, point `TONVERK_CARD` at the 2026.12b
backup containing 26L and 26Lb. The test rewrites each project, then separately
points E38 at E39's existing file in a temporary database. It also swaps, moves,
clears and adds slots, and checks that undoing those edits restores every
record.

```sh
TONVERK_CARD="/path/to/2026.12b" cargo test writer::tests::verify_backup -- --ignored --nocapture
```

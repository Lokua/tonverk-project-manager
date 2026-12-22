# Architecture

**Only saved project data may be edited.** Sample and wavetable files and
their folders are read-only. Never import, copy, rename, move, delete, or
rewrite audio files, including during cross-project pattern transfers.

Every project mutation must go through the **shared change-set and
verification mechanism**. Editing features describe the intended changes.
The shared writer applies and verifies them.

## Write workflow

1. **Plan.** Record the expected current state and intended result for each
   affected project database entry. Include references across projects,
   sample pools, internal mappings, and wavetables.
2. **Validate.** Check that the current state still matches the plan. Stop
   on conflicts before writing. Keep a recoverable backup of affected data.
3. **Apply.** Stage the changes using RocksDB 10.4.2 for project writes.
   Preserve sample IDs unless the change set explicitly remaps them.
4. **Verify.** Reopen the staged databases and compare every key and value
   against the original plus the planned changes. Unrelated entries,
   including unknown fields, must match byte for byte. Verify affected
   references against the existing files before reporting success.

If verification fails, discard staged changes or restore any replaced data.
Report the mismatch and recovery status.

Moving a slot between banks updates its assignment and dependent pattern
references. The underlying audio stays in place.

Leave Tonverk’s active copy alone and follow the
[project reload procedure](../README.md#reloading-the-active-project).

## Choosing Replacements

The Replace panel lists every WAV in the open card folder and can play any
of them. The native host serves the list and the audio read-only, and refuses
paths outside the folder. It plays only files that Save would accept.

Replacements appear in the pool immediately but stay in memory until Save.
The UI derives that view from the saved pool plus the pending changes, and
Save sends those changes to the native writer.

## Native Writer

`writer::stage` works on a temporary copy of a saved ProjectV19 database.
It accepts a no-op rewrite or replacements of existing bank assignments.
RocksDB and the app's table reader independently check the result. Dropping
the verified stage removes it.

Save checks the project against the table opened in the editor. It builds
and verifies a second directory beside the project and atomically exchanges
the directories. The hidden sibling then contains the previous project.
The app reports its path after Save. To recover, close the app, move the
current project aside, and rename the backup to the original project name.
Reload the saved project on Tonverk after transferring it to the card.

Every save also adds one line to `project-manager-changes.jsonl` in the
project folder. Each JSON line records the time in UTC, the backup folder, and
each changed slot with its old file, new file, and the patterns and tracks that
play it. The file is written in the stage after verification, so it reaches the
project only if the save succeeds. It is for people and tests to read. The app
never reads entries back. The tracks come from the project as it was before the
save, and `limitations` lists anything that could not be traced.

To repeat the read-only source experiment, point `TONVERK_CARD` at the
2026.12b backup containing 26L and 26Lb. The test rewrites each project,
then separately points E38 at E39's existing file in a temporary database.

```sh
TONVERK_CARD="/path/to/2026.12b" cargo test writer::tests::verify_backup -- --ignored --nocapture
```

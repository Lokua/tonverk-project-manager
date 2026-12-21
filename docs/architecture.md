# Architecture

**Every mutation to Tonverk project data or sample files must go through a
shared change-set and verification mechanism.** Editing features describe
the intended changes. The shared writer applies and verifies them.

## Write workflow

1. **Plan.** Record the expected current state and intended result for each
   affected file and database entry. Include references across projects,
   sample pools, internal mappings, and wavetables.
2. **Validate.** Check that the current state still matches the plan. Stop
   on conflicts before writing. Keep a recoverable backup of affected data.
3. **Apply.** Stage the changes using RocksDB 10.4.2 for project writes.
   Preserve sample IDs unless the change set explicitly remaps them.
4. **Verify.** Reopen the staged databases and compare every key and value
   against the original plus the planned changes. Unrelated entries,
   including unknown fields, must match byte for byte. Check file contents
   and affected references on disk before reporting success.

If verification fails, discard staged changes or restore any replaced data.
Report the mismatch and recovery status.

For example, copying a shared sample for one project changes only that
project’s references. Keep the original file for the other projects.
Leave Tonverk’s active copy alone and follow the
[project reload procedure](../README.md#reloading-the-active-project).

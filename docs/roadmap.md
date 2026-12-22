# Tonverk Project Manager Roadmap

V1 is a sample pool editor for Tonverk OS 1.5.2. Reorganizing slots should
preserve how a project sounds unless the user explicitly replaces a sample.

**Audio files and folders are always read-only.** Assign existing files and
change project references only. Card file management is permanently out of
scope.

## First Usable Milestone

1. **Native writer** — Stage project edits with RocksDB 10.4.2. Follow the
   [shared verification workflow](architecture.md), reject unsupported formats,
   and verify every key and value before publishing.
2. **Editing session** — Keep changes in memory with undo, redo, and a dirty
   indicator. Review pending changes and affected patterns and tracks before
   explicit Save (Cmd+S). Back up the project before writing, support recovery,
   and explain when to reload on Tonverk.
3. **Single slots** — Assign an existing sample to an empty slot. Replace an
   assignment while keeping the slot ID. Allow Clear only on unused or
   indirectly used slots, preserving the internal assignments and any references
   to the slot. Check cleared slots on hardware.
4. **Move and swap** — Move to an empty slot or swap occupied slots within and
   across banks. Update dependent references, including parameter locks. Built,
   but playback after a move still needs a check on hardware.

## Complete V1

- **Bulk actions** — Shift ranges, Cmd selection, bulk Clear, and bulk moves to
  a starting slot in a destination bank. Resolve conflicts before applying.
- **Wavetables** — Add, replace, move, swap, and clear are built for the
  independent wavetable pool. Playback after each edit still needs a check on
  hardware.
- **Browser** — Refine search, filters, audition, waveform controls, and usage
  reporting. Distinguish direct, indirect, missing, and unconfirmed references.
- **Release checks** — Test edits, recovery, and reloads on hardware. The
  earlier rewrite and sample reference experiments passed on Tonverk. The native
  editor still needs its own validation.
- **Downloads** — Provide a ready-made Mac app so no one has to build it.

## Later

- Organize and transfer patterns across banks and projects. Resolve conflicting
  pool layouts and preserve sounds, settings, and locks.
- Duplicate, rename, compare, and merge projects.
- Edit multisamples and velocity zones, and repair broken project references.
- Repair stale modulation. An LFO or envelope destination is stored as
  `parameter × 4096 + node`, and the node includes a track number. In 26L, 167
  of 1,504 destinations name a different track than their own. First check on
  hardware whether Tonverk ignores these or modulates the other track.

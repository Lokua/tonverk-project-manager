# Tonverk Project Manager Roadmap

V1 is a sample pool editor for Tonverk OS 1.5.2. Reorganizing slots should
preserve how a project sounds unless the user explicitly replaces a sample.

**Audio files and folders are always read-only.** Assign existing files and
change project references only. Card file management is permanently out of
scope.

Checked items are done. Hardware checks still to do are listed separately.

## First Usable Milestone

- [x] **Native writer** — Stage project edits with RocksDB 10.4.2. Follow the
      [shared verification workflow](architecture.md), reject unsupported
      formats, and verify every key and value before publishing.
- [x] **Editing session** — Keep changes in memory with undo, redo, and a dirty
      indicator. Review pending changes and affected patterns and tracks before
      explicit Save (Cmd+S). Back up the project before writing, support
      recovery, and explain when to reload on Tonverk.
- [x] **Single slots** — Assign an existing sample to an empty slot. Replace an
      assignment while keeping the slot ID. Allow Clear only on unused or
      indirectly used slots, preserving the internal assignments and any
      references to the slot.
  - [x] Check cleared slots on hardware.
- [x] **Move and swap** — Move to an empty slot or swap occupied slots within
      and across banks. Update dependent references, including parameter locks.
  - [x] Check playback after a move on hardware.

## Complete V1

- [ ] **Bulk actions** — Shift ranges, Cmd selection, bulk Clear, and bulk moves
      to a starting slot in a destination bank. Resolve conflicts before
      applying.
- [x] **Wavetables** — Add, replace, move, swap, and clear in the independent
      wavetable pool.
  - [x] Check playback after each edit on hardware.
- [x] **Patterns** — Move, swap, copy, clear, and rename patterns, and set their
      BPM. Move and clear tracks.
  - [x] Check each edit on hardware.
- [ ] **Browser** — Refine search, filters, audition, waveform controls, and
      usage reporting. Distinguish direct, indirect, missing, and unconfirmed
      references.
- [ ] **Release checks** — Test edits, recovery, and reloads on hardware. The
      earlier rewrite and sample reference experiments passed on Tonverk. The
      native editor still needs its own validation.
- [ ] **Linux and Windows** — Test saving, playback, shortcuts and quitting on
      both.
- [ ] **Downloads** — Provide ready-made apps so no one has to build them.

## Later

- [ ] Copy patterns to another project. Resolve conflicting pool layouts and
      preserve sounds, settings, and locks.
- [ ] Duplicate, rename, compare, and merge projects.
- [ ] Edit multisamples and velocity zones, and repair broken project
      references.
- [ ] Repair stale modulation. A modulation destination is stored as
      `parameter × 4096 + node`, and the node includes a track number. In 26L,
      167 of 1,504 destinations name a different track than their own. Of those,
      94 are pitch bend depth, 72 are mod wheel or breath assignments and 1 is
      an LFO. On hardware, pitch bend and breath did nothing on a track with
      these, and the menus showed no destination. Offer to point each one back
      at its own track or clear it. Track moves must rewrite track numbers so
      they don't cause this, and must not bring a stale destination back to
      life.
- [ ] Repair leftover internal samples. Tonverk can keep an instrument's
      internal samples after nothing uses them. In 26Lb, 37 of 459 are in no
      sample mapping, including 27 of the 31 samples in the factory instrument 4
      Toys. They show as unused, or as used indirectly if a pattern plays the
      same file through another ID. Offer to remove their assignments, never the
      files. First check on hardware that Tonverk accepts the gaps in the
      internal IDs.

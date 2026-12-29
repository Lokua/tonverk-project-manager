# Tonverk Project Manager Roadmap

## V1

- [x] **Wavetables** — Add, replace, move, swap, and clear wavetables in their
      own pool.
- [x] **Patterns** — Move, swap, copy, clear, and rename patterns, and set their
      BPM. Move and clear tracks.
- [x] **Browser** — Search the card, filter pool slots, audition files, and
      control waveform playback. Show direct, indirect, missing, and unconfirmed
      references.
- [x] **Downloads** — Provide ready-made apps for macOS, Linux, and Windows so
      no one has to build them.
- [ ] **Confirm Name Lengths and Tempo Range** Tonverk's limits for pattern
      names and tempo aren't documented. The app allows names of up to 16 plain
      characters, and 30 to 300 BPM in steps of 0.1.
- [ ] **Settings** light/dark/system mode
- [ ] **Linux and Windows** — Manually test saving, playback, shortcuts, and
      quitting on both platforms.

## V2

- [ ] **Card Browsing** — Show which slots a sample is assigned to and which
      patterns and projects use it. Let users add samples to project pools from
      the card browser.
- [ ] **Bulk Actions** — Select ranges with Shift and individual slots with Cmd.
      Clear selected slots or move them together to a starting slot in a
      destination bank. Resolve conflicts before applying changes.
- [ ] **Copy Patterns Between Projects** — Resolve conflicting pool layouts and
      preserve sounds, settings, and locks when copying patterns to another
      project.
- [ ] **Project Management** — Duplicate, rename, compare, and merge projects.
- [ ] ??? **Multisample Editing** — Edit multisamples and velocity zones, and
      repair broken project references.
- [ ] **Repair Mode** — Review project and SD card issues and choose which to
      fix.
  - [ ] **Stale modulation** — Offer to point each stale destination back at its
        own track or clear it. Track moves must update track numbers without
        reactivating stale destinations. A modulation destination is stored as
        `parameter × 4096 + node`, and the node includes a track number. In 26L,
        167 of 1,504 destinations point to another track. Of those, 94 are pitch
        bend depth, 72 are mod wheel or breath assignments, and 1 is an LFO. On
        hardware, pitch bend and breath had no effect on an affected track, and
        the menus showed no destination.
  - [ ] **Leftover internal samples** — Offer to remove assignments for internal
        samples that no sample mapping uses. Keep the files. First check on
        hardware that Tonverk accepts gaps in the internal IDs. In 26Lb, 37 of
        459 internal samples have no mapping, including 27 of the 31 samples in
        the factory instrument 4 Toys. They show as unused, or as used
        indirectly if a pattern plays the same file through another ID.
  - [ ] **SD card cleanup** — List the file types found on the card. For types
        known to be unnecessary to Tonverk, let users mark them for removal or
        ignore them.

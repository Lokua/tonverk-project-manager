# Canvas

Project settings for the global `canvas` skill.

## Project

- Canvas: https://claude.ai/artifact/T2rg2Kiqtm5RfaMFQbQ6jk ("Tonverk Project
  Manager").
- Canvas stylesheet: `design/canvas/project/app.css`. It mirrors
  `src/frontend/theme.css` and the Emotion styles in `src/frontend/`. Its
  canvas-only differences are listed at its top.
- Theme: every artboard puts `tv-root` on its root element. Its Theme tweak
  (`system`, `light`, `dark`) sets the color scheme.
- The **Current** page holds the approved design, in three sections:
  Pools, Patterns and System. New explorations go on the **Staging** page.
- Keep artboards few. `Main.dc.html` is one clickable component with every
  view and usage state. Replace, ReviewChanges, DiscardChanges, Start and
  Settings only import it with a different `screen`. `Patterns.dc.html` works
  the same way for pattern mode, and the other Pattern artboards import it.
  SystemLight imports System. Make every change in `Main.dc.html`, `Patterns.dc.html`,
  `System.dc.html` or `app.css`. Give each main step of pattern mode its own
  artboard, so reviewing it doesn't depend on clicking. Do not add artboards for
  window sizes.
- Every button has a background, and "on" buttons add a border. Fill a button
  with the accent only for the main action, and use the accent sparingly in the
  side panel.
- Main artboards are 900 × 580, the application's default window size. The
  minimum window is 560 × 420.
- Projects, samples, patterns and waveforms are sample data, not copy.
- PatternTransfer and the "Choose another project…" button are approved but not
  built. Everything else on the Current page matches the app.

## Port brief

Name each changed artboard and the component it maps to under `src/frontend/`.
Cover the stylesheet diff, markup and inline style changes, new interactions,
and any change that needs native support. Mark open questions "to confirm".

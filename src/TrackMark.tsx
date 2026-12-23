import styled from '@emotion/styled'

/*
  The fill shows what a track holds: a small square for empty, a dot for a sound
  without trigs, and a tint for trigs. A border means selected, or the
  destination of a move. The track being moved is solid.
*/
const TrackMark = styled.button`
  --cell-line: light-dark(var(--accent), #c2d6fb);
  display: grid;
  place-items: center;
  width: 17px;
  height: 17px;
  padding: 0;
  border: 0;
  border-radius: 2px;
  background: transparent;

  &[data-state='none']::before {
    width: 3px;
    height: 3px;
    content: '';
    background: light-dark(var(--border-canvas), #4d4d4d);
  }

  /* The ring makes the dot 7px wide in dark only. */
  &[data-state='sound']::before {
    width: 5px;
    height: 5px;
    content: '';
    background: light-dark(
      color-mix(in srgb, var(--accent) 65%, var(--bg-canvas)),
      #799fdc
    );
    border-radius: 50%;
    box-shadow: 0 0 0 1px light-dark(transparent, #799fdc);
  }

  &[data-state='trigs'] {
    background: light-dark(
      color-mix(in srgb, var(--accent) 45%, var(--bg-canvas)),
      #5077b9
    );
  }

  &:hover:not(:disabled),
  &[aria-pressed='true'],
  &[data-target='true'] {
    box-shadow: inset 0 0 0 2px var(--cell-line);
  }

  &[data-moving='true'] {
    background: var(--cell-line);

    &::before {
      display: none;
    }
  }

  &:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.3;
  }
`

export default TrackMark

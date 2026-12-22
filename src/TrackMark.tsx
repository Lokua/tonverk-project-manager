import styled from '@emotion/styled'

/*
  The fill shows what a track holds: a small square for empty, a dot for a sound
  without trigs, and a tint for trigs. A border means selected, or the
  destination of a move. The track being moved is solid.
*/
const TrackMark = styled.button`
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
    background: var(--border-canvas);
  }

  &[data-state='sound']::before {
    width: 5px;
    height: 5px;
    content: '';
    background: color-mix(in srgb, var(--accent) 65%, var(--bg-canvas));
    border-radius: 50%;
  }

  &[data-state='trigs'] {
    background: color-mix(in srgb, var(--accent) 45%, var(--bg-canvas));
  }

  &:hover:not(:disabled),
  &[aria-pressed='true'],
  &[data-target='true'] {
    box-shadow: inset 0 0 0 2px var(--accent);
  }

  &[data-moving='true'] {
    background: var(--accent);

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

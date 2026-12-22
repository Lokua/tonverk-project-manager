import styled from '@emotion/styled'

const Waveform = styled.div`
  position: relative;
  display: grid;
  place-items: center;
  overflow: hidden;
  border: 1px solid var(--border-canvas);
  background: var(--bg-canvas);

  /* drawWaveform reads both colors. The canvas has no visible border. */
  > canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border-color: var(--separator-color);
    color: var(--text-color);
  }

  > span {
    position: relative;
  }

  > input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: crosshair;
    appearance: none;

    &::-webkit-slider-thumb {
      width: 1px;
      height: 1px;
      appearance: none;
    }
  }

  &:has(input:focus-visible) {
    outline: 1px solid var(--accent);
  }

  > i {
    position: absolute;
    inset: 0 auto 0 0;
    width: 1px;
    background: var(--cursor-color);
    pointer-events: none;
  }
`

export default Waveform

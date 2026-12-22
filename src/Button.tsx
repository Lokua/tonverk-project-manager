import styled from '@emotion/styled'

// Every button has a background. A border means on.
const Button = styled.button`
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 26px;
  padding: 0 9px;
  border: 1px solid transparent;
  border-radius: 2px;
  background: var(--button-bg);
  color: var(--text-color);
  font-size: 11px;
  line-height: 1;
  white-space: nowrap;

  &:hover {
    background: var(--button-hover);
  }

  &:active {
    background: var(--button-active);
  }

  &:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  &[aria-pressed='true'] {
    border-color: var(--accent-border);
    background: var(--accent-selected);
    color: var(--strong-text);
  }

  &:disabled {
    background: var(--button-bg);
    cursor: not-allowed;
    opacity: 0.45;
  }

  svg {
    display: block;
    width: 14px;
    height: 14px;
  }
`

export default Button

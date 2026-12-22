import styled from '@emotion/styled'
import type { ReactNode } from 'react'

import Icon from './Icon'

// Adapted from Xtal's Checkbox. A transparent input covers the drawn box.
const Label = styled.label`
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  white-space: nowrap;
  cursor: pointer;
`

const Box = styled.span`
  position: relative;
  display: grid;
  place-items: center;
  width: 16px;
  height: 16px;
  border: 1px solid transparent;
  border-radius: 2px;
  background: var(--button-bg);
  color: var(--strong-text);

  label:hover > & {
    background: var(--button-hover);
  }

  label > &:has(input:checked) {
    border-color: var(--accent-border);
    background: var(--accent-selected);
  }

  &:has(input:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    cursor: pointer;
    opacity: 0;
  }

  svg {
    width: 12px;
    height: 12px;
    pointer-events: none;
  }
`

type Props = {
  checked: boolean
  onChange: (checked: boolean) => void
  children: ReactNode
}

export default function Checkbox({ checked, onChange, children }: Props) {
  return (
    <Label>
      <Box>
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => {
            onChange(event.currentTarget.checked)
          }}
        />
        {checked && <Icon name="check" />}
      </Box>
      {children}
    </Label>
  )
}

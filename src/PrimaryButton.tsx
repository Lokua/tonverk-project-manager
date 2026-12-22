import styled from '@emotion/styled'

import Button from './Button'

// At most one per area, such as Save or Use in a slot.
const PrimaryButton = styled(Button)`
  &:not(:disabled) {
    background: var(--accent);
    color: var(--on-accent);
    font-weight: bold;

    &:hover {
      background: color-mix(in srgb, var(--accent) 85%, var(--strong-text));
    }
  }
`

export default PrimaryButton

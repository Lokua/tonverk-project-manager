import styled from '@emotion/styled'

import Button from './Button'

const BankButton = styled(Button)`
  display: grid;
  flex: 1;
  align-content: center;
  gap: 3px;
  height: 36px;
  padding: 0;
  font-size: 13px;

  span {
    font-size: 10px;
  }

  &[aria-pressed='true'] b {
    color: var(--accent);
  }

  &[data-vacant='true'] b {
    font-weight: normal;
    color: var(--quiet-text);
  }
`

export default BankButton

import styled from '@emotion/styled'

import Button from '../shared/Button'

type Props = {
  message: string
  onDismiss: () => void
}

const Bar = styled.div`
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  max-height: 30%;
  padding: 6px 10px 6px 12px;
  overflow: auto;
  background: var(--bg-controls);
  border-bottom: 1px solid var(--border-color);
  border-left: 2px solid var(--warning);
  color: var(--warning);
  font-size: 11px;
  line-height: 1.5;
  overflow-wrap: anywhere;
`

export default function ErrorBar({ message, onDismiss }: Props) {
  return (
    <Bar role="alert">
      {message}
      <Button type="button" onClick={onDismiss}>
        Dismiss
      </Button>
    </Bar>
  )
}

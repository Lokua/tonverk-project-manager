import styled from '@emotion/styled'

import Button from '../shared/Button'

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

type Props = {
  label: string
  banks: {
    name: string
    used: number
    capacity: number
  }[]
  // What the used count is of, as read out to screen readers.
  unit: 'occupied' | 'patterns'
  index: number
  onSelectBank: (position: number) => void
}

export default function BankPicker({
  label,
  banks,
  unit,
  index,
  onSelectBank,
}: Props) {
  return (
    <nav aria-label={label}>
      {banks.map(({ name, used, capacity }, position) => (
        <BankButton
          key={name}
          type="button"
          aria-label={`Bank ${name}, ${used} of ${capacity} ${unit}`}
          aria-pressed={position === index}
          data-vacant={used === 0}
          onClick={() => {
            onSelectBank(position)
          }}
        >
          <b>{name}</b>
          <span>{used}</span>
        </BankButton>
      ))}
    </nav>
  )
}

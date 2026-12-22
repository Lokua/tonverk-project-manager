import styled from '@emotion/styled'
import { type ReactNode, useId, useState } from 'react'

const Field = styled.div`
  display: grid;
  gap: 4px;
  min-width: 0;

  label {
    font-size: 10px;
    color: var(--quiet-text);
  }

  input {
    width: 100%;
    height: 28px;
    padding: 0 8px;
    border: 1px solid var(--border-color);
    border-radius: 2px;
    background: var(--bg-canvas);
    color: var(--text-color);
    font-size: 11px;

    &::placeholder {
      color: var(--quiet-text);
      opacity: 1;
    }

    &:focus {
      border-color: var(--accent);
      outline: none;
    }

    &[aria-invalid='true'] {
      border-color: var(--warning);
    }
  }
`

type Props = {
  label: ReactNode
  value: string
  title?: string
  placeholder?: string
  maxLength?: number
  inputMode?: 'text' | 'decimal'
  disabled?: boolean
  // Ignore typing or pasting that would leave any other text.
  accepts?: (draft: string) => boolean
  // Return the value to keep, or undefined while it can't be used.
  parse: (draft: string) => string | undefined
  onCommit: (value: string) => void
}

// A text field that applies its value on Enter or when it loses focus, so
// typing a name makes one change to undo. Escape drops the draft.
export default function DraftField({
  label,
  value,
  accepts,
  parse,
  onCommit,
  ...input
}: Props) {
  const id = useId()
  const [draft, setDraft] = useState<string>()
  const isInvalid = draft !== undefined && parse(draft) === undefined

  function commit() {
    const next = draft === undefined ? undefined : parse(draft)
    setDraft(undefined)

    if (next !== undefined && next !== value) {
      onCommit(next)
    }
  }

  return (
    <Field>
      <label htmlFor={id}>{label}</label>
      <input
        {...input}
        id={id}
        type="text"
        autoComplete="off"
        spellCheck={false}
        // Lets the app apply an open draft before saving or closing.
        data-draft
        aria-invalid={isInvalid}
        value={draft ?? value}
        onChange={(event) => {
          const next = event.currentTarget.value

          if (!accepts || accepts(next)) {
            setDraft(next)
          }
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) {
            return
          }

          if (event.key === 'Enter') {
            commit()
          } else if (event.key === 'Escape') {
            event.preventDefault()
            setDraft(undefined)
          }
        }}
      />
    </Field>
  )
}

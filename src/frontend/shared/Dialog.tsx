import styled from '@emotion/styled'
import { type ReactNode, useEffect, useId, useRef } from 'react'

const Panel = styled.dialog`
  display: flex;
  flex-direction: column;
  width: min(580px, calc(100% - 32px));
  max-height: 75%;
  padding: 14px;
  color: var(--text-color);
  background: var(--bg-controls);
  border: 1px solid var(--border-color);

  &[data-narrow='true'] {
    width: min(440px, calc(100% - 32px));
  }

  &::backdrop {
    background: rgb(0 0 0 / 35%);
  }

  h2 {
    margin: 0 0 10px;
    font-size: 12px;
    color: var(--strong-text);
  }

  p {
    margin: 0;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  > footer {
    display: flex;
    flex: none;
    justify-content: flex-end;
    gap: 4px;
    margin-top: 14px;
  }
`

const Body = styled.div`
  min-height: 0;
  /* Leave room for focus outlines, which this scroll area would crop. */
  margin: 0 -4px;
  padding: 0 4px;
  overflow: auto;
`

type Props = {
  title: string
  narrow?: boolean
  actions: ReactNode
  children: ReactNode
  onClose: () => void
}

export default function Dialog({
  title,
  narrow,
  actions,
  children,
  onClose,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const heading = useId()

  useEffect(function openModal() {
    const dialog = ref.current
    dialog?.showModal()

    return () => dialog?.close()
  }, [])

  return (
    <Panel
      ref={ref}
      aria-labelledby={heading}
      data-narrow={narrow}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <h2 id={heading}>{title}</h2>
      <Body>{children}</Body>
      <footer>{actions}</footer>
    </Panel>
  )
}

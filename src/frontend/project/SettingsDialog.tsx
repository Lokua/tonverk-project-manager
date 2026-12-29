import styled from '@emotion/styled'
import { useId } from 'react'

import Button from '../shared/Button'
import Dialog from '../shared/Dialog'
import type { Theme } from './preferences'

const Row = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
  border-top: 1px solid var(--border-color);

  > [role='group'] {
    display: flex;
    gap: 4px;
  }
`

const themes = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
} satisfies Record<Theme, string>

type Props = {
  theme: Theme
  onChangeTheme: (theme: Theme) => void
  onClose: () => void
}

export default function SettingsDialog({
  theme,
  onChangeTheme,
  onClose,
}: Props) {
  const label = useId()

  return (
    <Dialog
      narrow
      title="Settings"
      actions={
        <Button type="button" onClick={onClose}>
          Close
        </Button>
      }
      onClose={onClose}
    >
      <Row>
        <span id={label}>Theme</span>
        <div role="group" aria-labelledby={label}>
          {(Object.keys(themes) as Theme[]).map((choice) => (
            <Button
              key={choice}
              type="button"
              aria-pressed={theme === choice}
              onClick={() => {
                onChangeTheme(choice)
              }}
            >
              {themes[choice]}
            </Button>
          ))}
        </div>
      </Row>
    </Dialog>
  )
}

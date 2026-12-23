import styled from '@emotion/styled'
import type { ReactNode } from 'react'

import Button, { IconButton } from '../shared/Button'
import Checkbox from '../shared/Checkbox'
import Icon from '../shared/Icon'

const Panel = styled.section`
  display: grid;
  flex: none;
  grid-template-rows: 26px minmax(0, 1fr);
  gap: 6px;
  height: 104px;
  padding: 7px 10px 10px;
  background: var(--bg-controls);
  border-top: 1px solid var(--border-color);

  @media (max-height: 500px) {
    height: 80px;
  }

  > header {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;

    > label {
      margin-left: 8px;
    }

    > span {
      flex: 1;
      color: var(--quiet-text);
      white-space: nowrap;
    }

    > button + span {
      margin-left: 6px;
    }
  }
`

export type Compare = {
  hear: 'current' | 'new'
  onHear: (choice: 'current' | 'new') => void
}

export type PlayerOptions = {
  compare?: Compare
  playOnSelect: boolean
  onChangePlayOnSelect: (enabled: boolean) => void
}

type Props = PlayerOptions & {
  playing: boolean
  disabled: boolean
  // What the play button does while playing.
  endAction: 'stop' | 'pause'
  controls: ReactNode
  children: ReactNode
  onClickPlay: () => void
}

export default function PlayerFrame({
  compare,
  playOnSelect,
  playing,
  disabled,
  endAction,
  controls,
  children,
  onClickPlay,
  onChangePlayOnSelect,
}: Props) {
  const endLabel = endAction === 'stop' ? 'Stop' : 'Pause'
  const playLabel = playing ? endLabel : 'Play'

  return (
    <Panel aria-label="Player">
      <header>
        <IconButton
          type="button"
          aria-label={playLabel}
          title={`${playLabel} (Space)`}
          disabled={disabled}
          onClick={onClickPlay}
        >
          <Icon name={playing ? endAction : 'play'} />
        </IconButton>
        {controls}
        {compare && (
          <>
            <Button
              type="button"
              aria-pressed={compare.hear === 'current'}
              onClick={() => {
                compare.onHear('current')
              }}
            >
              Current
            </Button>
            <Button
              type="button"
              aria-pressed={compare.hear === 'new'}
              onClick={() => {
                compare.onHear('new')
              }}
            >
              New
            </Button>
          </>
        )}
        <Checkbox checked={playOnSelect} onChange={onChangePlayOnSelect}>
          Play on select
        </Checkbox>
      </header>
      {children}
    </Panel>
  )
}

import styled from '@emotion/styled'
import type { ReactNode } from 'react'

import Button, { IconButton, PrimaryButton } from '../../shared/Button'
import Icon from '../../shared/Icon'
import { formatShortcut } from '../../shared/keyboard'
import type { Card, Project } from '../bridge'
import type { EditingMode } from '../preferences'
import ProjectMenu from './ProjectMenu'

const Bar = styled.header`
  position: relative;
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
  padding: 7px 10px;
  background: var(--bg-controls);
  border-bottom: 1px solid var(--border-color);

  > nav,
  > .AppActions {
    display: flex;
    gap: 4px;
    margin-left: 6px;
    padding-left: 11px;
    border-left: 1px solid var(--border-color);
  }

  button span {
    color: var(--quiet-text);
  }

  small {
    font-size: 10px;
    color: var(--quiet-text);
  }

  > [role='status'] {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-align: right;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Small windows keep every control and drop the counts. */
  @media (max-width: 760px) {
    flex-wrap: wrap;

    > nav,
    > .AppActions {
      margin-left: 2px;
      padding-left: 6px;
    }

    /* The views of a mode get their own row. */
    > nav:nth-of-type(2) {
      order: 1;
      width: 100%;
      margin-left: 0;
      padding-left: 0;
      border-left: 0;
    }

    > nav button {
      padding: 0 6px;
    }

    > nav button span {
      display: none;
    }
  }
`

type Props = {
  card: Card
  project: Project
  mode: EditingMode
  views?: ReactNode
  status: string
  editable?: boolean
  busy: boolean
  changeCount: number
  canUndo: boolean
  canRedo: boolean
  saved: boolean
  onChangeMode: (mode: EditingMode) => void
  onOpenProject: (project: Project, index: number) => void
  onOpenFolder: () => void
  onReview: () => void
  onShowSaved: () => void
  onUndo: () => void
  onRedo: () => void
  onSave: () => void
  onOpenSettings: () => void
}

export default function TopBar({
  card,
  project,
  mode,
  views,
  status,
  editable,
  busy,
  changeCount,
  canUndo,
  canRedo,
  saved,
  onChangeMode,
  onOpenProject,
  onOpenFolder,
  onReview,
  onShowSaved,
  onUndo,
  onRedo,
  onSave,
  onOpenSettings,
}: Props) {
  const dirty = changeCount > 0

  return (
    <Bar>
      <ProjectMenu
        card={card}
        project={project}
        busy={busy}
        onOpenProject={onOpenProject}
        onOpenFolder={onOpenFolder}
      />
      <nav aria-label="Editing mode">
        <Button
          type="button"
          aria-pressed={mode === 'patterns'}
          onClick={() => {
            onChangeMode('patterns')
          }}
        >
          Patterns
        </Button>
        <Button
          type="button"
          aria-pressed={mode === 'pools'}
          onClick={() => {
            onChangeMode('pools')
          }}
        >
          Pools
        </Button>
      </nav>
      {views}
      <small role="status">{status}</small>
      {editable === false && <small>Read-only</small>}
      {editable && (
        <>
          {saved && !dirty && (
            <Button
              type="button"
              title="Reload the project on Tonverk"
              onClick={onShowSaved}
            >
              Saved
            </Button>
          )}
          {dirty && (
            <Button
              type="button"
              title="Review unsaved changes"
              disabled={busy}
              onClick={onReview}
            >
              {changeCount} unsaved
            </Button>
          )}
          <IconButton
            type="button"
            aria-label="Undo"
            title={`Undo (${formatShortcut('Z')})`}
            disabled={!canUndo}
            onClick={onUndo}
          >
            <Icon name="undo" />
          </IconButton>
          <IconButton
            type="button"
            aria-label="Redo"
            title={`Redo (${formatShortcut('Z', true)})`}
            disabled={!canRedo}
            onClick={onRedo}
          >
            <Icon name="redo" />
          </IconButton>
          <PrimaryButton
            type="button"
            title={`Save project (${formatShortcut('S')})`}
            disabled={busy || !dirty}
            onClick={onSave}
          >
            Save
          </PrimaryButton>
        </>
      )}
      <div className="AppActions">
        <IconButton
          type="button"
          aria-label="Settings"
          title={`Settings (${formatShortcut(',')})`}
          onClick={onOpenSettings}
        >
          <Icon name="settings" />
        </IconButton>
      </div>
    </Bar>
  )
}

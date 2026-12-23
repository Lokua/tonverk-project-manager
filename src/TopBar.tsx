import styled from '@emotion/styled'
import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react'

import Button from './Button'
import IconButton from './IconButton'
import PrimaryButton from './PrimaryButton'
import Icon from './Icon'
import type { Card, Project } from './bridge'
import { formatShortcut } from './keyboard'

const Bar = styled.header`
  position: relative;
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
  padding: 7px 10px;
  background: var(--bg-controls);
  border-bottom: 1px solid var(--border-color);

  > nav {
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

    > nav {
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

const ProjectButton = styled(Button)`
  max-width: 190px;
  font-size: 13px;
  font-weight: bold;
  color: var(--strong-text);

  b {
    overflow: hidden;
    line-height: 1.3;
    text-overflow: ellipsis;
  }

  svg {
    flex: none;
  }

  @media (max-width: 760px) {
    max-width: 100px;
  }
`

const Menu = styled.div`
  position: absolute;
  top: calc(100% + 2px);
  left: 10px;
  z-index: 5;
  width: 270px;
  max-height: calc(100vh - 60px);
  padding: 6px;
  overflow: auto;
  border: 1px solid var(--border-canvas);
  border-radius: 2px;
  background: var(--bg-controls);
  box-shadow: 0 8px 24px rgb(0 0 0 / 35%);

  > p {
    margin: 0;
    padding: 6px 9px 8px;
    font-size: 10px;
    color: var(--quiet-text);
    overflow-wrap: anywhere;
  }

  > hr {
    height: 1px;
    margin: 6px 0;
    border: 0;
    background: var(--border-color);
  }

  > button {
    justify-content: space-between;
    width: 100%;
    height: 30px;
    margin-top: 4px;
    font-size: 12px;
  }
`

type Props = {
  card: Card
  project: Project
  mode: 'patterns' | 'samples'
  views?: ReactNode
  status: string
  editable?: boolean
  busy: boolean
  changeCount: number
  canUndo: boolean
  canRedo: boolean
  saved: boolean
  onChangeMode: (mode: Props['mode']) => void
  onOpenProject: (project: Project, index: number) => void
  onOpenFolder: () => void
  onReview: () => void
  onShowSaved: () => void
  onUndo: () => void
  onRedo: () => void
  onSave: () => void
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
          aria-pressed={mode === 'samples'}
          onClick={() => {
            onChangeMode('samples')
          }}
        >
          Samples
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
    </Bar>
  )
}

type ProjectMenuProps = Pick<
  Props,
  'card' | 'project' | 'busy' | 'onOpenProject' | 'onOpenFolder'
>

function ProjectMenu({
  card,
  project,
  busy,
  onOpenProject,
  onOpenFolder,
}: ProjectMenuProps) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const onPointerDown = useEffectEvent((event: PointerEvent) => {
    const target = event.target as Node
    const inside =
      menuRef.current?.contains(target) || buttonRef.current?.contains(target)

    if (!inside) {
      setOpen(false)
    }
  })

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
      buttonRef.current?.focus()
    }
  })

  useEffect(
    function closeFromOutside() {
      if (!open) {
        return
      }

      window.addEventListener('pointerdown', onPointerDown)
      window.addEventListener('keydown', onKeyDown)

      return () => {
        window.removeEventListener('pointerdown', onPointerDown)
        window.removeEventListener('keydown', onKeyDown)
      }
    },
    [open],
  )

  return (
    <>
      <ProjectButton
        ref={buttonRef}
        type="button"
        aria-controls="projects"
        aria-expanded={open}
        title={project.path}
        disabled={busy}
        onClick={() => {
          setOpen(!open)
        }}
      >
        <b>{project.name}</b>
        <Icon name="chevron" />
      </ProjectButton>
      {open && (
        <Menu ref={menuRef} id="projects" role="group" aria-label="Projects">
          <p>{card.root}</p>
          {card.projects.map((entry, index) => (
            <Button
              key={entry.path}
              type="button"
              title={entry.path}
              aria-pressed={entry === project}
              onClick={() => {
                setOpen(false)
                onOpenProject(entry, index)
              }}
            >
              {entry.name}
              {entry.factory && <small>Factory</small>}
            </Button>
          ))}
          <hr />
          <Button
            type="button"
            onClick={() => {
              setOpen(false)
              onOpenFolder()
            }}
          >
            Open another folder…
          </Button>
        </Menu>
      )}
    </>
  )
}

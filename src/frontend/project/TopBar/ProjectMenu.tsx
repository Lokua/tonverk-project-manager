import styled from '@emotion/styled'
import { useEffect, useEffectEvent, useRef, useState } from 'react'

import Button from '../../shared/Button'
import Icon from '../../shared/Icon'
import type { Card, Project } from '../bridge'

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
  busy: boolean
  onOpenProject: (project: Project, index: number) => void
  onOpenFolder: () => void
}

export default function ProjectMenu({
  card,
  project,
  busy,
  onOpenProject,
  onOpenFolder,
}: Props) {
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

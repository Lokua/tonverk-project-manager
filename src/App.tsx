import styled from '@emotion/styled'
import { useEffect, useState } from 'react'

import SamplePool from './SamplePool'
import type { Pool } from './banks'
import Button from './Button'
import {
  type Card,
  type Project,
  chooseCard,
  connect,
  openProject,
} from './bridge'

const Shell = styled.main`
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: auto;

  > header,
  > footer {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 10px 16px;
    background: var(--bg-controls);
  }

  > header {
    border-bottom: 1px solid var(--border-color);

    strong {
      max-width: 25%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  > footer {
    justify-content: space-between;
    font-size: 11px;
    border-top: 1px solid var(--border-color);
  }

  h1,
  h2,
  p:not([class]) {
    margin: 0;
  }

  h1 {
    font-size: 17px;
    color: var(--strong-text);
  }

  h2 {
    font-size: 12px;
  }

  p {
    line-height: 1.65;
    overflow-wrap: anywhere;
  }

  small {
    font-size: 10px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--accent);
  }

  [role='alert'] {
    color: var(--warning);
  }
`

const Path = styled.span`
  flex: 1;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
`

const Start = styled.section`
  width: min(460px, 90%);
  padding: 32px 0;
  margin: auto;

  h1 {
    margin: 12px 0;
  }

  button {
    height: 30px;
    padding: 0 16px;
    font-size: 12px;
  }
`

const Warning = styled.p`
  padding: 10px 14px;
  margin: 20px 0;
  border-left: 2px solid var(--warning);
  background: var(--bg-controls);

  strong {
    display: block;
    color: var(--warning);
  }
`

const Browser = styled.section`
  display: grid;
  flex: 1;
  min-height: 0;
  grid-template-columns: clamp(138px, 18%, 215px) minmax(0, 1fr);

  &[data-collapsed='true'] {
    grid-template-columns: minmax(0, 1fr);
  }

  > aside {
    padding: 12px 8px;
    overflow: auto;
    background: var(--bg-controls);
    border-right: 1px solid var(--border-color);
  }

  > aside h2 {
    margin: 0 8px 12px;
  }

  > article {
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding: 14px;
    gap: 10px;
    overflow-wrap: anywhere;
  }

  > aside button {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    padding: 8px;
    text-align: left;
    overflow-wrap: anywhere;
    background: transparent;
    border: 1px solid transparent;

    &:hover {
      background: var(--button-hover);
    }

    &[aria-pressed='true'] {
      background: var(--accent-selected);
      border-color: var(--accent-border);
    }
  }
`

export default function App() {
  const [status, setStatus] = useState('Checking saved selection…')
  const [pool, setPool] = useState<Pool>()
  const [error, setError] = useState('')
  const [card, setCard] = useState<Card>()
  const [selected, setSelected] = useState<Project>()
  const [collapsed, setCollapsed] = useState(false)

  useEffect(function connectToHost() {
    return connect((message) => {
      setStatus('')

      switch (message.type) {
        case 'samples':
          setPool(message.pool)
          break
        case 'loaded':
          setPool(undefined)
          setCollapsed(false)
          setCard(message.card)
          setSelected(undefined)

          if (message.project != null) {
            onClickProject(
              message.card.projects[message.project],
              message.project,
            )
          } else if (message.missing) {
            setError('The saved project is missing. Choose another project.')
          }
          break
        case 'failed':
          setError(message.message)
          break
      }
    })
  }, [])

  const busy = Boolean(status)

  function onClickToggleProjects() {
    setCollapsed((previous) => !previous)
  }

  function onClickChoose() {
    setStatus('Opening folder…')
    setError('')
    chooseCard()
  }

  function onClickProject(project: Project, index: number) {
    setPool(undefined)
    setSelected(project)
    setError('')
    setStatus('Reading samples…')
    openProject(index)
  }

  const choose = (
    <Button disabled={busy} onClick={onClickChoose}>
      {card ? 'Change folder' : 'Open SD card folder'}
    </Button>
  )

  return (
    <Shell>
      <header>
        {card && (
          <Button
            aria-controls="projects"
            aria-expanded={!collapsed}
            onClick={onClickToggleProjects}
          >
            <span aria-hidden="true">{collapsed ? '▶' : '◀'}</span> Projects
          </Button>
        )}
        {collapsed && selected && (
          <strong title={selected.path}>{selected.name}</strong>
        )}
        <small>SD card</small>
        <Path title={card?.root}>{card?.root ?? 'No folder selected'}</Path>
        {card && choose}
      </header>
      {error && <p role="alert">{error}</p>}
      {card ? (
        <Browser data-collapsed={collapsed}>
          <aside hidden={collapsed} id="projects">
            <h2>Projects ({card.projects.length})</h2>
            {card.projects.map((project, index) => (
              <button
                key={project.path}
                title={project.path}
                disabled={busy}
                aria-pressed={selected === project}
                onClick={() => onClickProject(project, index)}
              >
                {project.name}
                {project.factory && <small>Factory</small>}
              </button>
            ))}
          </aside>
          <article>
            {selected ? (
              pool && <SamplePool pool={pool} />
            ) : (
              <p>
                {card.projects.length
                  ? 'Select a project to browse its sample pool.'
                  : 'No Tonverk projects found. Choose a folder containing a full SD card copy.'}
              </p>
            )}
          </article>
        </Browser>
      ) : (
        <Start>
          <small>Tonverk Project Manager</small>
          <h1>Open an SD Card Copy</h1>
          <p>
            Choose the folder containing User and Elektron. The app will find
            projects inside it automatically.
          </p>
          <Warning>
            <strong>Edits will change files in the selected folder.</strong>
            Use a working copy on your computer. Keep your original backup
            untouched and never select the physical SD card.
          </Warning>
          {choose}
        </Start>
      )}
      <footer>
        <span role="status">{status || 'Ready'}</span>
        <small>Read-only build</small>
      </footer>
    </Shell>
  )
}

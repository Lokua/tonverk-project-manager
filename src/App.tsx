import styled from '@emotion/styled'
import { useEffect, useEffectEvent, useRef, useState } from 'react'

import SamplePool from './SamplePool'
import { type Pool, slotLabel } from './banks'
import { displayCardPath, groupHits } from './usage'
import Button from './Button'
import {
  type Card,
  type Project,
  type ReferenceIndex,
  type Replacement,
  chooseCard,
  connect,
  openProject,
  pickReplacement,
  quit,
  saveReplacements,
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
    flex: none;
    gap: 8px;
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
    min-height: 45px;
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
  min-width: 0;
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

const ToolbarGroup = styled.div`
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
`

const Status = styled.span`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const Dialog = styled.dialog`
  width: min(580px, calc(100% - 32px));
  max-height: 75%;
  padding: 14px;
  color: var(--text-color);
  background: var(--bg-controls);
  border: 1px solid var(--border-color);

  &::backdrop {
    background: rgb(0 0 0 / 35%);
  }

  > header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 10px;
  }

  > ul {
    padding-left: 20px;
    overflow-wrap: anywhere;
  }

  li + li {
    margin-top: 6px;
  }
`

export default function App() {
  const [status, setStatus] = useState('Checking saved selection…')
  const [pool, setPool] = useState<Pool>()
  const [error, setError] = useState('')
  const [card, setCard] = useState<Card>()
  const [selected, setSelected] = useState<Project>()
  const [references, setReferences] = useState<ReferenceIndex>()
  const [collapsed, setCollapsed] = useState(false)

  const [editable, setEditable] = useState(false)
  const [saving, setSaving] = useState(false)
  const [history, setHistory] = useState<Replacement[][]>([[]])
  const [step, setStep] = useState(0)
  const [backup, setBackup] = useState('')
  const reviewRef = useRef<HTMLDialogElement>(null)
  const backupRef = useRef<HTMLDialogElement>(null)
  const confirmRef = useRef<HTMLDialogElement>(null)
  const discardAction = useRef<(() => void) | null>(null)
  const changes = history[step]

  const receive = useEffectEvent<Parameters<typeof connect>[0]>((message) => {
    if (message.type === 'references') {
      setReferences(message.index)
      return
    }

    if (message.type === 'close') {
      if (!saving) {
        confirmDiscard(quit)
      }
      return
    }

    setStatus('')

    switch (message.type) {
      case 'samples':
        setPool(message.pool)
        setEditable(message.editable)
        break
      case 'samplePicked': {
        const before = pool?.slots[message.id]

        if (!before) {
          break
        }

        const previous = changes.find((change) => change.id === message.id)
        const after = message.path

        if (after === previous?.after) {
          break
        }

        const next = changes.filter((change) => change.id !== message.id)

        if (after !== before) {
          next.push({
            id: message.id,
            before,
            after,
          })
        } else if (!previous) {
          break
        }

        setHistory([...history.slice(0, step + 1), next])
        setStep(step + 1)
        break
      }
      case 'saved':
        setSaving(false)
        resetHistory()
        setBackup(message.backup)
        setReferences(undefined)
        setStatus('Reloading project…')
        openProject(message.index)
        break
      case 'saveFailed':
        setSaving(false)
        setError(message.message)
        break
      case 'loaded':
        setPool(undefined)
        setCollapsed(false)
        setReferences(undefined)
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

  const onShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (
      !event.metaKey ||
      event.altKey ||
      event.ctrlKey ||
      confirmRef.current?.open ||
      reviewRef.current?.open ||
      backupRef.current?.open
    ) {
      return
    }

    if (event.key.toLowerCase() === 's' && !event.shiftKey) {
      event.preventDefault()
      onClickSave()
    }

    if (
      event.key.toLowerCase() === 'z' &&
      !(
        event.target instanceof HTMLElement &&
        event.target.matches('input, textarea, [contenteditable]')
      )
    ) {
      event.preventDefault()
      changeStep(event.shiftKey ? 1 : -1)
    }
  })

  useEffect(function connectToHost() {
    const disconnect = connect((message) => receive(message))
    const handleKeyDown = (event: KeyboardEvent) => {
      onShortcut(event)
    }
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      disconnect()
    }
  }, [])

  const busy = Boolean(status)

  function resetHistory() {
    setHistory([[]])
    setStep(0)
  }

  function confirmDiscard(action: () => void) {
    if (changes.length === 0) {
      action()
      return
    }

    if (!confirmRef.current?.open) {
      discardAction.current = action
      confirmRef.current?.showModal()
    }
  }

  function changeStep(offset: number) {
    if (!busy) {
      setStep(Math.min(history.length - 1, Math.max(0, step + offset)))
    }
  }

  function onClickSave() {
    if (busy || !editable || changes.length === 0) {
      return
    }

    setError('')
    setBackup('')
    setSaving(true)
    setStatus('Verifying and saving project…')
    saveReplacements(changes)
  }

  function onReplace(id: number) {
    setError('')
    setStatus('Choosing a replacement…')
    pickReplacement(id)
  }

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
    resetHistory()
    setBackup('')
    setSelected(project)
    setError('')
    setStatus('Reading samples…')
    openProject(index)
  }

  const choose = (
    <Button disabled={busy} onClick={() => confirmDiscard(onClickChoose)}>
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
        {card && (
          <ToolbarGroup>
            {choose}
            {editable && (
              <ToolbarGroup role="group" aria-label="Project Edits">
                <Button
                  disabled={busy || step === 0}
                  onClick={() => changeStep(-1)}
                >
                  Undo
                </Button>
                <Button
                  disabled={busy || step + 1 >= history.length}
                  onClick={() => changeStep(1)}
                >
                  Redo
                </Button>
                <Button
                  disabled={busy || changes.length === 0}
                  onClick={onClickSave}
                >
                  Save Project
                </Button>
              </ToolbarGroup>
            )}
          </ToolbarGroup>
        )}
      </header>
      <Dialog
        ref={confirmRef}
        onClose={() => {
          discardAction.current = null
        }}
      >
        <header>
          <h2>Discard unsaved slot changes?</h2>
        </header>
        <Button autoFocus onClick={() => confirmRef.current?.close()}>
          Keep editing
        </Button>
        <Button
          onClick={() => {
            const action = discardAction.current
            confirmRef.current?.close()
            action?.()
          }}
        >
          Discard changes
        </Button>
      </Dialog>
      <Dialog ref={reviewRef} aria-labelledby="pending-heading">
        <header>
          <h2 id="pending-heading">Pending Replacements</h2>
          <Button onClick={() => reviewRef.current?.close()}>Done</Button>
        </header>
        {pool && changes.length > 0 && (
          <>
            <ul>
              {changes.map(({ id, before, after }) => {
                const patterns = groupHits(pool.usage.bySlot, [id])
                return (
                  <li key={id}>
                    <strong>{slotLabel(id)}</strong> {displayCardPath(before)} →{' '}
                    {displayCardPath(after)}
                    {patterns.length > 0 ? (
                      <ul>
                        {patterns.map(([pattern, tracks]) => (
                          <li key={pattern}>
                            {pattern} · {[...tracks.keys()].join(', ')}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p>No direct pattern references found.</p>
                    )}
                  </li>
                )
              })}
            </ul>
            {pool.usage.limitations.length > 0 && (
              <p>Pattern usage is incomplete.</p>
            )}
          </>
        )}
      </Dialog>
      <Dialog ref={backupRef} aria-labelledby="backup-heading">
        <header>
          <h2 id="backup-heading">Project Backup</h2>
          <Button onClick={() => backupRef.current?.close()}>Done</Button>
        </header>
        <p>{backup}</p>
      </Dialog>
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
                onClick={() =>
                  confirmDiscard(() => onClickProject(project, index))
                }
              >
                {project.name}
                {project.factory && <small>Factory</small>}
              </button>
            ))}
          </aside>
          <article>
            {selected ? (
              pool && (
                <SamplePool
                  project={selected.path}
                  changes={changes}
                  editingBusy={busy}
                  onReplace={editable ? onReplace : undefined}
                  pool={pool}
                  references={references}
                />
              )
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
        <Status role={error ? 'alert' : 'status'} title={error || undefined}>
          {error ||
            status ||
            (backup ? 'Project saved. Reload it on Tonverk.' : 'Ready')}
        </Status>
        <ToolbarGroup>
          {changes.length > 0 && (
            <Button
              disabled={busy}
              onClick={() => reviewRef.current?.showModal()}
            >
              Review Changes ({changes.length})
            </Button>
          )}
          {backup && (
            <Button onClick={() => backupRef.current?.showModal()}>
              Backup
            </Button>
          )}
          {!editable && <small>Read-only</small>}
        </ToolbarGroup>
      </footer>
    </Shell>
  )
}

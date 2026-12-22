import styled from '@emotion/styled'
import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react'

import Button from './Button'
import PrimaryButton from './PrimaryButton'
import Dialog from './Dialog'
import ReviewDialog from './ReviewDialog'
import SamplePool from './SamplePool'
import Start from './Start'
import TopBar from './TopBar'
import type { Pool } from './banks'
import {
  type Card,
  type Project,
  type ReferenceIndex,
  chooseCard,
  connect,
  openProject,
  quit,
  restoreSelection,
  saveEdits,
  savePreferences,
} from './bridge'
import { type Edits, listChanges, noEdits, toProjectEdits } from './edits'
import { type Preferences, defaultPreferences } from './preferences'

const Shell = styled.div`
  display: flex;
  flex-direction: column;
  height: 100%;
`

const Editor = styled.main`
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
`

const ErrorBar = styled.div`
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  max-height: 30%;
  padding: 6px 10px 6px 12px;
  overflow: auto;
  background: var(--bg-controls);
  border-bottom: 1px solid var(--border-color);
  border-left: 2px solid var(--warning);
  color: var(--warning);
  font-size: 11px;
  line-height: 1.5;
  overflow-wrap: anywhere;
`

const Message = styled.p`
  margin: auto;
  color: var(--quiet-text);
`

type Leaving = {
  destination: string
  action: () => void
}

export default function App() {
  const [status, setStatus] = useState('Checking saved selection…')
  const [error, setError] = useState('')
  const [card, setCard] = useState<Card>()
  const [selected, setSelected] = useState<Project>()
  const [pool, setPool] = useState<Pool>()
  const [references, setReferences] = useState<ReferenceIndex>()
  const [editable, setEditable] = useState(false)
  const [saving, setSaving] = useState(false)
  const [history, setHistory] = useState<Edits[]>([noEdits])
  const [step, setStep] = useState(0)
  const [preferences, setPreferences] = useState(defaultPreferences)
  const [backup, setBackup] = useState('')
  const [dialog, setDialog] = useState<'review' | 'saved'>()
  const [leaving, setLeaving] = useState<Leaving>()
  const afterSave = useRef<(() => void) | null>(null)
  const restored = useRef(false)
  const edits = history[step]
  const changes = pool ? listChanges(pool, edits) : []
  const busy = Boolean(status)

  const receive = useEffectEvent<Parameters<typeof connect>[0]>((message) => {
    switch (message.type) {
      case 'references':
        setReferences(message.index)
        break
      case 'preferences':
        setPreferences(message.preferences)
        break
      case 'close':
        if (!saving) {
          confirmLeaving('quit', quit)
        }
        break
      case 'samples': {
        const action = afterSave.current
        afterSave.current = null
        setStatus('')
        setSaving(false)
        setPool(message.pool)
        setEditable(message.editable)
        resetHistory()
        action?.()
        break
      }
      case 'saved':
        // Keep showing the edits until the saved project has been read back.
        setBackup(message.backup)
        setReferences(undefined)
        setStatus('Reloading project…')
        openProject(message.index)
        break
      case 'saveFailed':
        afterSave.current = null
        setStatus('')
        setSaving(false)
        setError(message.message)
        break
      case 'loaded':
        setStatus('')
        setCard(message.card)
        setSelected(undefined)
        setPool(undefined)
        setReferences(undefined)
        setBackup('')
        resetHistory()

        if (message.project != null) {
          onOpenProject(message.card.projects[message.project], message.project)
        } else if (message.missing) {
          setError('The saved project is missing. Choose another project.')
        }
        break
      case 'failed':
        setStatus('')
        setError(message.message)

        // The project was saved but can't be read back.
        if (saving) {
          afterSave.current = null
          setSaving(false)
          setPool(undefined)
          resetHistory()
        }
        break
      case 'ready':
      case 'cancelled':
        setStatus('')
        break
    }
  })

  const onShortcut = useEffectEvent((event: KeyboardEvent) => {
    const isPlainCommand = event.metaKey && !event.altKey && !event.ctrlKey

    if (!isPlainCommand || document.querySelector('dialog[open]')) {
      return
    }

    const key = event.key.toLowerCase()
    const isTyping =
      event.target instanceof HTMLElement &&
      event.target.matches('input:not([type=range]), textarea')

    if (key === 's' && !event.shiftKey) {
      event.preventDefault()
      onSave()
    }

    if (key === 'z' && !isTyping) {
      event.preventDefault()
      changeStep(event.shiftKey ? 1 : -1)
    }
  })

  useEffect(function connectToHost() {
    const disconnect = connect(receive)
    window.addEventListener('keydown', onShortcut)

    // Live refresh reruns effects. Restoring again would drop unsaved edits.
    if (!restored.current) {
      restored.current = true
      restoreSelection()
    }

    return () => {
      window.removeEventListener('keydown', onShortcut)
      disconnect()
    }
  }, [])

  function onChangePreferences(changes: Partial<Preferences>) {
    const next = {
      ...preferences,
      ...changes,
    }
    setPreferences(next)
    savePreferences(next)
  }

  function resetHistory() {
    setHistory([noEdits])
    setStep(0)
  }

  function changeStep(offset: number) {
    if (!busy) {
      setStep(Math.min(history.length - 1, Math.max(0, step + offset)))
    }
  }

  // Unsaved edits belong to the open project, so leaving it asks first.
  function confirmLeaving(destination: string, action: () => void) {
    if (!changes.length) {
      action()
    } else if (!leaving) {
      setDialog(undefined)
      setLeaving({
        destination,
        action,
      })
    }
  }

  // The update returns the same edits when there is nothing to do.
  function onEdit(update: (edits: Edits) => Edits) {
    if (busy || !editable || !pool) {
      return
    }

    const next = update(edits)

    if (next !== edits) {
      setHistory([...history.slice(0, step + 1), next])
      setStep(step + 1)
    }
  }

  function onSave() {
    if (busy || !editable || !pool || !changes.length) {
      return
    }

    setDialog(undefined)
    setError('')
    setBackup('')
    setSaving(true)
    setStatus('Verifying and saving…')
    saveEdits(toProjectEdits(pool, edits))
  }

  function onOpenFolder() {
    setError('')
    setStatus('Opening folder…')
    chooseCard()
  }

  function onOpenProject(project: Project, index: number) {
    setPool(undefined)
    resetHistory()
    setBackup('')
    setSelected(project)
    setError('')
    setStatus('Reading samples…')
    openProject(index)
  }

  function onSwitchProject(project: Project, index: number) {
    if (project !== selected || !pool) {
      confirmLeaving(`open ${project.name}`, () => {
        onOpenProject(project, index)
      })
    }
  }

  function renderTopBar(views?: ReactNode) {
    return (
      card &&
      selected && (
        <TopBar
          card={card}
          project={selected}
          views={views}
          status={status}
          editable={pool && editable}
          busy={busy}
          changeCount={changes.length}
          canUndo={!busy && step > 0}
          canRedo={!busy && step + 1 < history.length}
          saved={Boolean(backup)}
          onOpenProject={onSwitchProject}
          onOpenFolder={() => {
            confirmLeaving('open another folder', onOpenFolder)
          }}
          onReview={() => {
            setDialog('review')
          }}
          onShowSaved={() => {
            setDialog('saved')
          }}
          onUndo={() => {
            changeStep(-1)
          }}
          onRedo={() => {
            changeStep(1)
          }}
          onSave={onSave}
        />
      )
    )
  }

  return (
    <Shell>
      {error && (
        <ErrorBar role="alert">
          {error}
          <Button
            type="button"
            onClick={() => {
              setError('')
            }}
          >
            Dismiss
          </Button>
        </ErrorBar>
      )}
      {selected ? (
        <Editor>
          {pool ? (
            <SamplePool
              key={selected.path}
              project={selected.path}
              references={references}
              pool={pool}
              edits={edits}
              editable={editable}
              busy={busy}
              preferences={preferences}
              onChangePreferences={onChangePreferences}
              onEdit={onEdit}
              renderTopBar={renderTopBar}
            />
          ) : (
            <>
              {renderTopBar()}
              <Message>
                {status || 'This project couldn’t be opened. Choose another.'}
              </Message>
            </>
          )}
        </Editor>
      ) : (
        <Start
          card={card}
          status={status}
          onOpenProject={onOpenProject}
          onOpenFolder={onOpenFolder}
        />
      )}
      {selected && pool && dialog === 'review' && (
        <ReviewDialog
          project={selected.name}
          changes={changes}
          onRevert={(change) => {
            onEdit(change.revert)
          }}
          onSave={onSave}
          onClose={() => {
            setDialog(undefined)
          }}
        />
      )}
      {selected && dialog === 'saved' && (
        <Dialog
          narrow
          title={`${selected.name} is saved`}
          onClose={() => {
            setDialog(undefined)
          }}
          actions={
            <PrimaryButton
              type="button"
              onClick={() => {
                setDialog(undefined)
              }}
            >
              Close
            </PrimaryButton>
          }
        >
          <p>
            Reload it on Tonverk to hear the changes. The previous version is
            kept at {backup}.
          </p>
        </Dialog>
      )}
      {selected && leaving && (
        <Dialog
          narrow
          title={`Save changes to ${selected.name} first?`}
          onClose={() => {
            setLeaving(undefined)
          }}
          actions={
            <>
              <Button
                type="button"
                onClick={() => {
                  setLeaving(undefined)
                  leaving.action()
                }}
              >
                Discard changes
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setLeaving(undefined)
                }}
              >
                Keep editing
              </Button>
              <PrimaryButton
                type="button"
                onClick={() => {
                  setLeaving(undefined)
                  afterSave.current = leaving.action
                  onSave()
                }}
              >
                Save
              </PrimaryButton>
            </>
          }
        >
          <p>
            {changes.length === 1
              ? '1 change isn’t'
              : `${changes.length} changes aren’t`}{' '}
            saved yet. You’re about to {leaving.destination}.
          </p>
        </Dialog>
      )}
    </Shell>
  )
}

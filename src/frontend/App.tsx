import styled from '@emotion/styled'
import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

import PatternEditor from './patterns/PatternEditor'
import PoolEditor from './pools/PoolEditor'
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
} from './project/bridge'
import {
  type Edits,
  listChanges,
  listPatternChanges,
  noEdits,
  toProjectEdits,
} from './project/edits'
import ErrorBar from './project/ErrorBar'
import type { Patterns } from './project/patterns'
import type { Pools } from './project/pools'
import { type Preferences, defaultPreferences } from './project/preferences'
import ReviewDialog from './project/ReviewDialog'
import SavedDialog from './project/SavedDialog'
import SettingsDialog from './project/SettingsDialog'
import Start from './project/Start'
import TopBar from './project/TopBar'
import UnsavedDialog from './project/UnsavedDialog'
import { holdsCommand, holdsSystemKey } from './shared/keyboard'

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
  const [pools, setPools] = useState<Pools>()
  const [patterns, setPatterns] = useState<Patterns | null>(null)
  const [references, setReferences] = useState<ReferenceIndex>()
  const [editable, setEditable] = useState(false)
  const [saving, setSaving] = useState(false)
  const [history, setHistory] = useState<Edits[]>([noEdits])
  const [step, setStep] = useState(0)
  const [preferences, setPreferences] = useState(defaultPreferences)
  const mode = preferences.editingMode
  const [backup, setBackup] = useState('')
  const [dialog, setDialog] = useState<'review' | 'saved' | 'settings'>()
  const [leaving, setLeaving] = useState<Leaving>()
  const afterSave = useRef<(() => void) | null>(null)
  const restored = useRef(false)
  const edits = history[step]
  const changes = pools ? listChanges(pools, edits) : []
  const patternChanges = patterns
    ? listPatternChanges(patterns, edits.patterns)
    : []
  const changeCount = changes.length + patternChanges.length
  const busy = Boolean(status)

  const receive = useEffectEvent<Parameters<typeof connect>[0]>((message) => {
    switch (message.type) {
      case 'references':
        setReferences(message.index)
        break
      case 'preferences':
        setPreferences(message.preferences)
        break
      case 'openSettings':
        onOpenSettings()
        break
      case 'close':
        applyDraft(() => {
          onRequestQuit()
        })
        break
      case 'opened': {
        const action = afterSave.current
        afterSave.current = null
        setStatus('')
        setSaving(false)
        setPools(message.pools)
        setPatterns(message.patterns)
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
        setPools(undefined)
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
          setPools(undefined)
          resetHistory()
        }
        break
      case 'ready':
      case 'cancelled':
        setStatus('')
        break
    }
  })

  const onRequestQuit = useEffectEvent(() => {
    if (!saving) {
      confirmLeaving('quit', quit)
    }
  })

  const onRequestSave = useEffectEvent(onSave)

  const onShortcut = useEffectEvent((event: KeyboardEvent) => {
    const isPlainCommand =
      holdsCommand(event) && !event.altKey && !holdsSystemKey(event)
    const key = event.key.toLowerCase()

    if (!isPlainCommand) {
      return
    }

    if (key === 'q' && !event.shiftKey) {
      event.preventDefault()
      applyDraft(() => {
        onRequestQuit()
      })
    }

    if (document.querySelector('dialog[open]')) {
      return
    }

    if (key === ',' && !event.shiftKey) {
      event.preventDefault()
      onOpenSettings()
      return
    }

    const isTyping =
      event.target instanceof HTMLElement &&
      event.target.matches('input:not([type=range]), textarea')

    if (key === 's' && !event.shiftKey) {
      event.preventDefault()
      applyDraft(() => {
        onRequestSave()
      })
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

  useLayoutEffect(
    function applyTheme() {
      document.documentElement.dataset.theme = preferences.theme
    },
    [preferences.theme],
  )

  function onOpenSettings() {
    if (!dialog && !leaving && !document.querySelector('dialog[open]')) {
      setDialog('settings')
    }
  }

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
    if (!changeCount) {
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
    if (busy || !editable || !pools) {
      return
    }

    const next = update(edits)

    if (next !== edits) {
      setHistory([...history.slice(0, step + 1), next])
      setStep(step + 1)
    }
  }

  function onSave() {
    if (busy || !editable || !pools || !changeCount) {
      return
    }

    setDialog(undefined)
    setError('')
    setBackup('')
    setSaving(true)
    setStatus('Verifying and saving…')
    saveEdits(toProjectEdits(pools, edits))
  }

  function onOpenFolder() {
    setError('')
    setStatus('Opening folder…')
    chooseCard()
  }

  function onOpenProject(project: Project, index: number) {
    setPools(undefined)
    resetHistory()
    setBackup('')
    setSelected(project)
    setError('')
    setStatus('Reading samples…')
    openProject(index)
  }

  function onSwitchProject(project: Project, index: number) {
    if (project !== selected || !pools) {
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
          mode={mode}
          views={views}
          status={status}
          editable={pools && editable}
          busy={busy}
          changeCount={changeCount}
          canUndo={!busy && step > 0}
          canRedo={!busy && step + 1 < history.length}
          saved={Boolean(backup)}
          onChangeMode={(editingMode) => {
            onChangePreferences({
              editingMode,
            })
          }}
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
          onOpenSettings={onOpenSettings}
        />
      )
    )
  }

  return (
    <Shell>
      {error && (
        <ErrorBar
          message={error}
          onDismiss={() => {
            setError('')
          }}
        />
      )}
      {selected ? (
        <Editor>
          {pools && mode === 'patterns' ? (
            <>
              {renderTopBar()}
              {patterns ? (
                <PatternEditor
                  key={selected.path}
                  patterns={patterns}
                  pools={pools}
                  edits={edits}
                  editable={editable}
                  busy={busy}
                  onEdit={onEdit}
                />
              ) : (
                <Message>
                  Patterns can’t be read in this project’s format.
                </Message>
              )}
            </>
          ) : pools ? (
            <PoolEditor
              key={selected.path}
              project={selected.path}
              references={references}
              pools={pools}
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
      {dialog === 'settings' && (
        <SettingsDialog
          theme={preferences.theme}
          onChangeTheme={(theme) => {
            onChangePreferences({
              theme,
            })
          }}
          onClose={() => {
            setDialog(undefined)
          }}
        />
      )}
      {selected && pools && dialog === 'review' && (
        <ReviewDialog
          project={selected.name}
          changes={changes}
          patternChanges={patternChanges}
          onRevert={onEdit}
          onSave={onSave}
          onClose={() => {
            setDialog(undefined)
          }}
        />
      )}
      {selected && dialog === 'saved' && (
        <SavedDialog
          project={selected.name}
          backup={backup}
          onClose={() => {
            setDialog(undefined)
          }}
        />
      )}
      {selected && leaving && (
        <UnsavedDialog
          project={selected.name}
          destination={leaving.destination}
          changeCount={changeCount}
          onDiscard={() => {
            setLeaving(undefined)
            leaving.action()
          }}
          onKeep={() => {
            setLeaving(undefined)
          }}
          onSave={() => {
            setLeaving(undefined)
            afterSave.current = leaving.action
            onSave()
          }}
        />
      )}
    </Shell>
  )
}

// A text field applies its draft when it loses focus. Wait for that change to
// render before acting on the edits.
function applyDraft(action: () => void) {
  const field = document.activeElement

  if (field instanceof HTMLElement && field.matches('[data-draft]')) {
    field.blur()
  }

  setTimeout(action)
}

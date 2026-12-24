import styled from '@emotion/styled'
import { useEffect, useState } from 'react'

import { type AudioKind, type SlotFiles, formatSlot } from '../../project/pools'
import { loadCardFiles } from '../../project/bridge'
import { fileName, nearestFolder, sortPaths } from '../../project/cardFiles'
import { displayCardPath } from '../../project/usage'
import Button, { PrimaryButton } from '../../shared/Button'
import Pane from '../../shared/Pane'
import FileBrowser from './FileBrowser'
import FileList from './FileList'

const Impact = styled.p`
  flex: none;
  padding: 0 12px 8px;
  color: var(--quiet-text);
`

type Props = {
  kind: AudioKind
  id?: number
  path?: string
  impact: string
  slots: SlotFiles
  folder: string
  query: string
  candidate?: string
  busy: boolean
  onChangeFolder: (folder: string) => void
  onChangeQuery: (query: string) => void
  onPick: (file: string) => void
  onUse: (file: string) => void
  onNextEmpty?: () => void
  onDone: () => void
}

export default function SlotAssignPanel({
  kind,
  id,
  path,
  impact,
  slots,
  folder,
  query,
  candidate,
  busy,
  onChangeFolder,
  onChangeQuery,
  onPick,
  onUse,
  onNextEmpty,
  onDone,
}: Props) {
  const [files, setFiles] = useState<string[]>()
  const [error, setError] = useState('')

  useEffect(function readCard() {
    const abort = new AbortController()

    async function load() {
      try {
        const paths = await loadCardFiles(abort.signal)

        if (!abort.signal.aborted) {
          setFiles(sortPaths(paths))
        }
      } catch (error) {
        if (!abort.signal.aborted) {
          setError(
            error instanceof Error ? error.message : 'Could not read the card.',
          )
        }
      }
    }

    void load()

    return () => {
      abort.abort()
    }
  }, [])

  const slot = id === undefined ? 'slot' : formatSlot(kind, id)
  const canUse = id !== undefined
  const usable =
    canUse && !busy && candidate !== undefined && candidate !== path
  const useTitle = candidate
    ? `Use ${fileName(candidate)} in ${slot} (Return)`
    : 'Choose a file first'

  function onUseFile(file: string) {
    if (canUse && !busy && file !== path) {
      onUse(file)
    }
  }

  return (
    <Pane aria-label={`${path ? 'Replace' : 'Add'} ${kind}`}>
      <header>
        <h2 title={path && displayCardPath(path)}>
          {id === undefined ? (
            'Choose a slot'
          ) : (
            <>
              {path ? 'Replace' : 'Add to'} <b>{slot}</b>{' '}
              {path && fileName(path)}
            </>
          )}
        </h2>
        <Button type="button" onClick={onDone}>
          Done
        </Button>
      </header>
      <Impact>{impact}</Impact>
      {files ? (
        <FileBrowser
          files={files}
          kind={kind}
          slots={slots}
          folder={nearestFolder(files, folder)}
          query={query}
          candidate={candidate}
          onChangeFolder={onChangeFolder}
          onChangeQuery={onChangeQuery}
          onPick={onPick}
          onUse={onUseFile}
        />
      ) : (
        <FileList>
          <p role={error ? 'alert' : 'status'}>
            {error || 'Reading the card…'}
          </p>
        </FileList>
      )}
      <footer>
        <Button
          type="button"
          title="Go to the next empty slot"
          disabled={!onNextEmpty}
          onClick={onNextEmpty}
        >
          Next empty slot
        </Button>
        <PrimaryButton
          type="button"
          title={useTitle}
          disabled={!usable}
          onClick={() => {
            if (candidate) {
              onUseFile(candidate)
            }
          }}
        >
          Use in {slot}
        </PrimaryButton>
      </footer>
    </Pane>
  )
}

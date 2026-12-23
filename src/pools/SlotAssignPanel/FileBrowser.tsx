import styled from '@emotion/styled'
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

import { type AudioKind, type SlotFiles, formatSlot } from '../../project/pools'
import {
  fileName,
  folderOf,
  listFolder,
  searchFiles,
} from '../../project/cardFiles'
import { cardPath, displayCardPath } from '../../project/usage'
import Button from '../../shared/Button'
import Icon from '../../shared/Icon'
import { holdsCommand } from '../../shared/keyboard'
import FileList from './FileList'

const Search = styled.div`
  flex: none;
  padding: 0 12px 6px;

  input {
    width: 100%;
    height: 28px;
    padding: 0 8px;
    border: 1px solid var(--border-color);
    border-radius: 2px;
    background: var(--bg-canvas);
    color: var(--text-color);
    font-size: 11px;

    &::placeholder {
      color: var(--quiet-text);
      opacity: 1;
    }

    &:focus {
      border-color: var(--accent);
      outline: none;
    }
  }
`

const Crumbs = styled.nav`
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  padding: 0 12px 8px;

  button {
    height: 22px;
    max-width: 100%;
    padding: 0 6px;
    overflow: hidden;
  }

  [aria-current='true'] {
    color: var(--strong-text);
    font-weight: bold;
  }

  i {
    font-style: normal;
    color: var(--quiet-text);
  }
`

// Drawing every match would make typing slow on a card with thousands.
const pageSize = 200

type Props = {
  files: string[]
  kind: AudioKind
  slots: SlotFiles
  folder: string
  query: string
  candidate?: string
  onChangeFolder: (folder: string) => void
  onChangeQuery: (query: string) => void
  onPick: (file: string) => void
  onUse: (file: string) => void
}

export default function FileBrowser({
  files,
  kind,
  slots,
  folder,
  query,
  candidate,
  onChangeFolder,
  onChangeQuery,
  onPick,
  onUse,
}: Props) {
  const [page, setPage] = useState({
    view: '',
    size: pageSize,
  })
  const listRef = useRef<HTMLDivElement>(null)
  const focusFile = useRef(false)
  const searching = query.trim() !== ''
  const view = searching ? `?${query}` : folder

  useLayoutEffect(
    function revealCandidate() {
      if (!candidate) {
        return
      }

      const button = listRef.current?.querySelector<HTMLElement>(
        '[data-file][aria-pressed="true"]',
      )
      button?.scrollIntoView({
        block: 'nearest',
      })

      if (focusFile.current) {
        focusFile.current = false
        button?.focus({
          preventScroll: true,
        })
      }
    },
    [candidate],
  )

  useLayoutEffect(
    function showTopOfList() {
      listRef.current?.scrollTo(0, 0)
    },
    [view],
  )

  const listing = searching
    ? {
        folders: [],
        files: searchFiles(files, query),
      }
    : listFolder(files, folder)
  const matches = listing.files
  const position = candidate ? matches.indexOf(candidate) : -1
  const size = page.view === view ? page.size : pageSize
  // Arrow keys can move past the end of the page.
  const shown = matches.slice(0, Math.max(size, position + 1))
  const remaining = matches.length - shown.length
  const assigned = slotsByFile(kind, slots)
  const parts = folder.split('/').filter(Boolean)

  function onArrow(event: ReactKeyboardEvent) {
    const down = event.key === 'ArrowDown'

    if (!down && event.key !== 'ArrowUp') {
      return
    }

    event.preventDefault()

    if (!matches.length) {
      return
    }

    const last = matches.length - 1
    const step = down ? 1 : -1
    const next = holdsCommand(event)
      ? down
        ? last
        : 0
      : position < 0
        ? 0
        : Math.max(0, Math.min(last, position + step))

    if (next !== position) {
      focusFile.current = true
      onPick(matches[next])
    }
  }

  function onKeyDownFiles(event: ReactKeyboardEvent) {
    const target = event.target as HTMLElement
    const isOtherButton =
      target.matches('button') && target.dataset.file !== candidate

    if (event.key === 'Enter' && candidate && !isOtherButton) {
      event.preventDefault()

      if (!event.repeat) {
        onUse(candidate)
      }
      return
    }

    onArrow(event)
  }

  return (
    <>
      <Search>
        <input
          type="search"
          aria-label="Search the whole card"
          placeholder="Search the whole card"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            onChangeQuery(event.currentTarget.value)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' && !holdsCommand(event)) {
              onArrow(event)
            }
          }}
        />
      </Search>
      {!searching && (
        <Crumbs aria-label="Folder">
          {['Card', ...parts].map((name, index) => {
            const target = parts
              .slice(0, index)
              .map((part) => `${part}/`)
              .join('')

            return [
              index > 0 && (
                <i key={`${target}|`} aria-hidden="true">
                  /
                </i>
              ),
              <Button
                key={target}
                type="button"
                aria-current={index === parts.length}
                onClick={() => {
                  onChangeFolder(target)
                }}
              >
                {name}
              </Button>,
            ]
          })}
        </Crumbs>
      )}
      <FileList
        ref={listRef}
        role="group"
        aria-label="Files on the card"
        tabIndex={0}
        onKeyDown={onKeyDownFiles}
      >
        {!matches.length && !listing.folders.length && (
          <p>No matching files on this card.</p>
        )}
        {listing.folders.map(([name, count]) => (
          <Button
            key={name}
            type="button"
            onClick={() => {
              onChangeFolder(`${folder}${name}/`)
            }}
          >
            <Icon name="folder" />
            <span>{name}</span>
            <small>{count}</small>
          </Button>
        ))}
        {shown.map((file) => (
          <Button
            key={file}
            type="button"
            data-file={file}
            title={displayCardPath(file)}
            aria-pressed={file === candidate}
            onClick={() => {
              onPick(file)
            }}
            onDoubleClick={() => {
              onUse(file)
            }}
          >
            <Icon name="wave" />
            <span>
              {fileName(file)}
              {searching && (
                <em>{displayCardPath(folderOf(file)).slice(0, -1)}</em>
              )}
            </span>
            <small>{assigned.get(file)?.join(' ')}</small>
          </Button>
        ))}
        {remaining > 0 && (
          <Button
            type="button"
            data-more
            onClick={() => {
              setPage({
                view,
                size: shown.length + pageSize,
              })
            }}
          >
            Show more ({remaining} left)
          </Button>
        )}
      </FileList>
    </>
  )
}

function slotsByFile(kind: AudioKind, slots: SlotFiles) {
  const labels = new Map<string, string[]>()

  for (const [id, path] of Object.entries(slots)) {
    const file = cardPath(path)
    labels.set(file, [
      ...(labels.get(file) ?? []),
      formatSlot(kind, Number(id)),
    ])
  }

  return labels
}

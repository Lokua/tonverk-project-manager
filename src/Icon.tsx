const outlines = {
  check: 'M2.5 7.5l3 3 6-7',
  chevron: 'M3.5 5.5L7 9l3.5-3.5',
  undo: 'M5 2.5L2 5.5l3 3M2.5 5.5H9a3 3 0 0 1 0 6H6',
  redo: 'M9 2.5l3 3-3 3M11.5 5.5H5a3 3 0 0 0 0 6h3',
  loop: 'M9.5 1.5l2 2-2 2M11.5 3.5H4a2.5 2.5 0 0 0-2.5 2.5v.5M4.5 12.5l-2-2 2-2M2.5 10.5H10A2.5 2.5 0 0 0 12.5 8v-.5',
  pingPong: 'M1.2 2.5v9M12.8 2.5v9M3.5 7h7M5.5 5l-2 2 2 2M8.5 5l2 2-2 2',
  folder: 'M2 3.5h3.5l1 1.5H12v6.5H2z',
  wave: 'M1.5 6v2M4 4v6M7 1.5v11M9.5 5v4M12.5 6v2',
}

const solids = {
  play: 'M3 1.5v11l9-5.5z',
  stop: 'M2.5 2.5h9v9h-9z',
  pause: 'M3 2h3v10H3zM8 2h3v10H8z',
}

type Props = {
  name: keyof typeof outlines | keyof typeof solids
}

export default function Icon({ name }: Props) {
  if (name === 'play' || name === 'stop' || name === 'pause') {
    return (
      <svg viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
        <path d={solids[name]} />
      </svg>
    )
  }

  return (
    <svg
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      aria-hidden="true"
    >
      <path d={outlines[name]} />
    </svg>
  )
}

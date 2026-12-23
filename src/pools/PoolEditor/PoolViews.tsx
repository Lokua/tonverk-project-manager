import Button from '../../shared/Button'

export type View = 'banks' | 'internal' | 'waves'

type Props = {
  view: View
  counts: Record<View, number>
  onSelectView: (view: View) => void
}

const views = [
  ['banks', 'Sample pool'],
  ['internal', 'Internal'],
  ['waves', 'Wavetables'],
] as const

export default function PoolViews({ view, counts, onSelectView }: Props) {
  return (
    <nav aria-label="Pool views">
      {views.map(([name, text]) => (
        <Button
          key={name}
          type="button"
          aria-pressed={view === name}
          onClick={() => {
            onSelectView(name)
          }}
        >
          {text} <span>{counts[name]}</span>
        </Button>
      ))}
    </nav>
  )
}

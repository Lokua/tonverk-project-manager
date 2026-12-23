import Button from '../../shared/Button'
import { type Filter, filters } from '../poolRows'

type Props = {
  filter: Filter
  rows: Record<Filter, number[]>
  internal: boolean
  // Usage is incomplete, so unused slots can't be confirmed.
  unconfirmed: boolean
  onSelectFilter: (filter: Filter) => void
}

export default function UsageFilters({
  filter,
  rows,
  internal,
  unconfirmed,
  onSelectFilter,
}: Props) {
  const listed = internal ? filters.filter((name) => name !== 'Empty') : filters

  return (
    <nav aria-label="Usage filters">
      {listed.map((name) => (
        <Button
          key={name}
          type="button"
          aria-pressed={filter === name}
          onClick={() => {
            onSelectFilter(name)
          }}
        >
          {name === 'Unused' && unconfirmed ? 'Unconfirmed' : name}{' '}
          <span>{rows[name].length}</span>
        </Button>
      ))}
    </nav>
  )
}

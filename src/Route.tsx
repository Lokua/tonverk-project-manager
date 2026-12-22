import styled from '@emotion/styled'

// What moves where, one leg per line.
const Route = styled.ul`
  display: grid;
  gap: 6px;
  margin: 0 0 12px;
  padding: 10px 0;
  border-block: 1px solid var(--border-color);
  list-style: none;

  > li {
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }

  span {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  b {
    flex: none;
    color: var(--strong-text);
  }
`

export default Route

import styled from '@emotion/styled'

// A list on the left and its side panel on the right.
const SplitView = styled.div`
  display: grid;
  flex: 1;
  min-height: 0;
  grid-template-columns: minmax(0, 1fr) clamp(236px, 38%, 420px);
  grid-template-rows: minmax(0, 1fr);
`

export default SplitView

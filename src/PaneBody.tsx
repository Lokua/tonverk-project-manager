import styled from '@emotion/styled'

const PaneBody = styled.div`
  flex: 1;
  min-height: 0;
  padding: 0 12px 12px;
  overflow: auto;

  > p {
    margin-bottom: 10px;
    overflow-wrap: anywhere;
  }

  strong {
    color: var(--strong-text);
  }
`

export default PaneBody

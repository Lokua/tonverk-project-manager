import styled from '@emotion/styled'

// The side panel shared by Details and Replace.
const Pane = styled.aside`
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  font-size: 11px;
  line-height: 1.45;
  background: var(--bg-controls);
  border-left: 1px solid var(--border-color);

  p {
    margin: 0;
  }

  small {
    font-size: 10px;
    color: var(--quiet-text);
  }

  > header {
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
    min-height: 42px;
    padding: 8px 8px 8px 12px;

    h2 {
      flex: 1;
      min-width: 0;
      margin: 0;
      overflow: hidden;
      font-size: 12px;
      color: var(--strong-text);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    h2 b {
      color: var(--accent);
    }
  }

  > footer {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    padding: 8px 8px 8px 12px;
    border-top: 1px solid var(--border-color);
  }
`

export default Pane

import styled from '@emotion/styled'

const FileList = styled.div`
  flex: 1;
  min-height: 0;
  overflow: auto;
  background: var(--bg-canvas);
  border-top: 1px solid var(--border-color);

  &:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: -1px;
  }

  > p {
    padding: 12px;
    color: var(--quiet-text);
  }

  > button {
    display: grid;
    grid-template-columns: 12px minmax(0, 1fr) auto;
    justify-content: stretch;
    width: 100%;
    height: auto;
    min-height: 26px;
    padding: 5px 10px;
    border-width: 0 0 1px;
    border-color: var(--border-color);
    border-radius: 0;
    background: transparent;
    line-height: 1.3;
    text-align: left;

    > span {
      overflow: hidden;
      text-overflow: ellipsis;
    }

    em {
      display: block;
      overflow: hidden;
      font-size: 10px;
      font-style: normal;
      color: var(--quiet-text);
      text-overflow: ellipsis;
    }

    &:hover {
      background: var(--accent-modified-hover);
    }

    &:focus-visible {
      outline-offset: -2px;
    }

    &[aria-pressed='true'] {
      border-color: var(--border-color);
      background: var(--accent-selected);
    }

    svg {
      width: 12px;
      height: 12px;
    }
  }

  > button[data-more] {
    display: block;
    text-align: center;
  }
`

export default FileList

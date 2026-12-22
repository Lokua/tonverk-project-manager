import styled from '@emotion/styled'

import Button from './Button'
import PrimaryButton from './PrimaryButton'
import type { Card, Project } from './bridge'

const Screen = styled.main`
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: auto;

  > section {
    width: min(460px, 90%);
    padding: 32px 0;
    margin: auto;
  }

  small {
    font-size: 10px;
    color: var(--quiet-text);
  }

  section > small:first-of-type {
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--accent);
  }

  h1 {
    margin: 12px 0;
    font-size: 17px;
    color: var(--strong-text);
  }

  p {
    line-height: 1.65;
    overflow-wrap: anywhere;

    &:not([class]) {
      margin: 0;
    }
  }

  [role='status'] {
    margin-top: 12px;
    color: var(--quiet-text);
  }
`

const Warning = styled.p`
  padding: 10px 14px;
  margin: 20px 0;
  border-left: 2px solid var(--warning);
  background: var(--bg-controls);

  strong {
    display: block;
    color: var(--warning);
  }
`

const ProjectList = styled.div`
  display: grid;
  gap: 6px;
  margin: 16px 0 20px;

  button {
    justify-content: space-between;
    height: 30px;
    font-size: 12px;
  }
`

type Props = {
  card?: Card
  status: string
  onOpenProject: (project: Project, index: number) => void
  onOpenFolder: () => void
}

export default function Start({
  card,
  status,
  onOpenProject,
  onOpenFolder,
}: Props) {
  const busy = Boolean(status)

  return (
    <Screen>
      <section>
        <small>Tonverk Project Manager</small>
        {card ? (
          <>
            <h1>Choose a Project</h1>
            <p>
              {card.projects.length
                ? card.root
                : 'No Tonverk projects found. Choose a folder containing a full SD card copy.'}
            </p>
            <ProjectList>
              {card.projects.map((project, index) => (
                <Button
                  key={project.path}
                  type="button"
                  title={project.path}
                  disabled={busy}
                  onClick={() => {
                    onOpenProject(project, index)
                  }}
                >
                  {project.name}
                  {project.factory && <small>Factory</small>}
                </Button>
              ))}
            </ProjectList>
            <Button type="button" disabled={busy} onClick={onOpenFolder}>
              Open another folder…
            </Button>
          </>
        ) : (
          <>
            <h1>Open an SD Card Copy</h1>
            <p>
              Choose the folder containing User and Elektron. The app will find
              projects inside it automatically.
            </p>
            <Warning>
              <strong>Edits will change files in the selected folder.</strong>
              Use a working copy on your computer. Keep your original backup
              untouched and never select the physical SD card.
            </Warning>
            <PrimaryButton type="button" disabled={busy} onClick={onOpenFolder}>
              Open SD card folder
            </PrimaryButton>
          </>
        )}
        <p role="status">{status}</p>
      </section>
    </Screen>
  )
}

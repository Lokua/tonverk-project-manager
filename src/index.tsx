import { Global } from '@emotion/react'
import { createRoot } from 'react-dom/client'

import App from './App'
import theme from './theme.css?inline'

const root = createRoot(document.getElementById('root')!)

function render(styles: string) {
  root.render(
    <>
      <Global styles={styles} />
      <App />
    </>,
  )
}

render(theme)

import.meta.hot?.accept('./theme.css?inline', (next) => {
  if (next) {
    render(next.default)
  }
})

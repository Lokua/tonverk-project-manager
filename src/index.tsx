import { Global } from '@emotion/react'
import { createRoot } from 'react-dom/client'

import App from './App'
import theme from './theme.css?inline'

createRoot(document.getElementById('root')!).render(
  <>
    <Global styles={theme} />
    <App />
  </>,
)

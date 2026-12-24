import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { registerBackButton } from './platform/native'
import { registerPushTap } from './platform/pushTap'
import { router } from './routes/router'
import { reloadOnStaleChunk } from './routes/staleChunks'

reloadOnStaleChunk()
registerBackButton()
registerPushTap((path) => void router.navigate(path))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

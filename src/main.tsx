import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { applyNewVersions } from './routes/appUpdate'
import { registerBackButton } from './platform/native'
import { registerPushTap } from './platform/pushTap'
import { router } from './routes/router'
import { reloadOnStaleChunk } from './routes/staleChunks'

reloadOnStaleChunk()
applyNewVersions(router)
registerBackButton()
registerPushTap((path) => void router.navigate(path))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

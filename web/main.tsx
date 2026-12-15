import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './tailwind.css' // first: it fixes the layer order before CopilotKit's stylesheet (pulled in by App) declares its own
import './user.ts' // installs the X-User-Id header before anything fetches
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

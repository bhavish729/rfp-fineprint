import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './user.ts' // installs the X-User-Id header before anything fetches
import App from './App.tsx'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource-variable/plus-jakarta-sans'
import './styles.css'
import App from './App'
import { registerSW } from 'virtual:pwa-register'

// Check for a new version whenever the app comes back to the screen (phones keep
// installed apps running in the background), and reload into it right away.
const midTask = () => /^\/(add|recipes\/(new|[^/]+\/(edit|cook)))\/?$/.test(location.pathname)
registerSW({
  immediate: true,
  // don't wipe a half-typed recipe or lose your place while cooking: reload after leaving that page
  onNeedReload() {
    const reload = () => (midTask() ? void setTimeout(reload, 2000) : location.reload())
    reload()
  },
  onRegisteredSW(_url, reg) {
    if (!reg) return
    const check = () => reg.update().catch(() => {})
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check()
    })
    setInterval(check, 30 * 60 * 1000)
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { fetchSettings } from './lib/api.js'
import { setSettings } from './lib/settings.js'

// Primero se cargan los Ajustes guardados (horario, precios…) para no mostrar precios viejos.
// Si la base de datos tarda más de 2.5 s o falla, se usan los de src/data/elcutz.js.
const timeout = new Promise((resolve) => setTimeout(resolve, 2500, null))
Promise.race([fetchSettings().catch(() => null), timeout]).then((data) => {
  if (data) setSettings(data)
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})

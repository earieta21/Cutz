import { useState } from 'react'
import { isAndroid, isIOS, isStandalone, useInstallPrompt } from '../lib/pwa.js'

const LS_DISMISSED = 'elcutz-install-dismissed'

/** "Instala el panel en tu celular": se puede cerrar y ya no vuelve a salir. */
export default function InstallCard() {
  const [canPrompt, install] = useInstallPrompt()
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(LS_DISMISSED) === '1' || isStandalone())
  const ios = isIOS()
  const android = isAndroid()

  if (dismissed || !(canPrompt || ios || android)) return null

  function close() {
    localStorage.setItem(LS_DISMISSED, '1')
    setDismissed(true)
  }

  return (
    <section className="card install" aria-labelledby="install-title">
      <div className="install-head">
        <img src="/icons/icon-192.png" alt="" width="48" height="48" className="install-icon" />
        <div className="stack-4">
          <h2 id="install-title" className="install-title">
            Instala el panel en tu celular
          </h2>
          <p className="muted small">Un ícono en tu pantalla de inicio que abre directo tu agenda.</p>
        </div>
        <button type="button" className="install-close" aria-label="Cerrar y no volver a mostrar" onClick={close}>
          ×
        </button>
      </div>

      {canPrompt ? (
        <button
          type="button"
          className="btn btn-accent"
          onClick={async () => {
            if (await install()) close()
          }}
        >
          Instalar
        </button>
      ) : ios ? (
        <ol className="install-steps">
          <li>
            Abre esta página en <strong>Safari</strong>.
          </li>
          <li>
            Toca <strong>Compartir</strong> <ShareIcon /> (abajo).
          </li>
          <li>
            Elige <strong>Agregar a inicio</strong> y luego <strong>Agregar</strong>.
          </li>
        </ol>
      ) : (
        <ol className="install-steps">
          <li>
            Abre esta página en <strong>Chrome</strong>.
          </li>
          <li>
            Toca el menú <strong>⋮</strong> (arriba a la derecha).
          </li>
          <li>
            Elige <strong>Instalar app</strong> o <strong>Agregar a pantalla principal</strong>.
          </li>
        </ol>
      )}
    </section>
  )
}

function ShareIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-label="(cuadro con flecha hacia arriba)" role="img" style={{ verticalAlign: '-2px' }}>
      <path d="M12 3v13M7 8l5-5 5 5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
    </svg>
  )
}

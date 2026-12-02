import { useEffect, useState } from 'react'

/**
 * El panel como app en el celular.
 * El manifest y las etiquetas de iPhone se agregan solo mientras se ve el panel (#admin),
 * para que un cliente que "instale" la página pública no caiga en el login.
 */

const HEAD_TAGS = [
  ['link', { rel: 'manifest', href: '/admin.webmanifest' }],
  ['link', { rel: 'apple-touch-icon', href: '/icons/apple-touch-icon.png' }],
  ['meta', { name: 'apple-mobile-web-app-capable', content: 'yes' }],
  ['meta', { name: 'mobile-web-app-capable', content: 'yes' }],
  ['meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'black' }],
  ['meta', { name: 'apple-mobile-web-app-title', content: 'El Cutz' }],
]

// Chrome avisa que se puede instalar con este evento; se guarda para el botón "Instalar".
let deferredPrompt = null
const listeners = new Set()
const emit = () => listeners.forEach((fn) => fn())

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferredPrompt = e
    emit()
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    emit()
  })
}

/** Agrega el manifest y registra el service worker mientras el panel está abierto. */
export function usePanelApp() {
  useEffect(() => {
    const els = HEAD_TAGS.map(([tag, attrs]) => {
      const el = document.createElement(tag)
      Object.assign(el, attrs)
      if (attrs.name) el.setAttribute('name', attrs.name)
      el.dataset.panel = ''
      document.head.appendChild(el)
      return el
    })
    // En desarrollo no: el service worker estorbaría la recarga automática de Vite.
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {})
    }
    return () => els.forEach((el) => el.remove())
  }, [])
}

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true

export const isIOS = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export const isAndroid = () => /Android/.test(navigator.userAgent)

/** ¿Chrome ofrece instalar? Regresa [puedeInstalar, instalar()]. */
export function useInstallPrompt() {
  const [, force] = useState(0)
  useEffect(() => {
    const fn = () => force((n) => n + 1)
    listeners.add(fn)
    return () => listeners.delete(fn)
  }, [])
  async function install() {
    if (!deferredPrompt) return false
    const p = deferredPrompt
    deferredPrompt = null
    await p.prompt()
    const { outcome } = await p.userChoice
    emit()
    return outcome === 'accepted'
  }
  return [Boolean(deferredPrompt), install]
}

/** ¿Hay internet? */
export function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  return online
}

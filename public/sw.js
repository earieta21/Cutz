/**
 * Service worker del panel (El Cutz).
 * Guarda solo el "cascarón" de la app (HTML, JS, CSS, íconos) para que abra rápido.
 * NUNCA guarda datos: Supabase y cualquier otro dominio pasan directo a internet.
 * Para forzar que todos bajen la versión nueva del cascarón, cambia CACHE.
 */
const CACHE = 'elcutz-shell-v1'
const SHELL = ['/', '/favicon.svg', '/admin.webmanifest', '/icons/icon-192.png', '/icons/apple-touch-icon.png']

const OFFLINE_HTML = `<!doctype html><html lang="es-MX"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#0D0D0D">
<title>Sin conexión · El Cutz</title></head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0D0D0D;color:#F4F1EC;font-family:system-ui,sans-serif;text-align:center;padding:24px">
<div><p style="font-size:48px;margin:0;color:#FF4FA3">●</p><h1 style="font-size:24px">Sin conexión</h1>
<p style="color:#B9B3AA">Revisa tu internet y vuelve a intentar.</p>
<button onclick="location.reload()" style="margin-top:12px;padding:14px 24px;border-radius:999px;border:0;background:#FF4FA3;color:#0D0D0D;font-weight:700;font-size:16px">Reintentar</button></div>
</body></html>`

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      await cache.addAll(SHELL)
      // También los archivos de la versión actual (/assets/… tienen nombre con hash).
      const html = await (await cache.match('/')).text()
      const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1])
      await cache.addAll(assets)
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key)
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  const url = new URL(req.url)
  // Solo archivos propios y de lectura. Supabase (otro dominio) y todo lo demás no se toca.
  if (req.method !== 'GET' || url.origin !== self.location.origin) return

  // Páginas: primero internet (para tener siempre la versión nueva); sin internet, la guardada.
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req)
          if (res.ok) (await caches.open(CACHE)).put('/', res.clone())
          return res
        } catch {
          return (
            (await caches.match('/')) ??
            new Response(OFFLINE_HTML, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } })
          )
        }
      })(),
    )
    return
  }

  // JS y CSS (/assets/…): su nombre cambia con cada versión, así que la copia guardada nunca es vieja.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(req)
        if (cached) return cached
        const res = await fetch(req)
        if (res.ok) (await caches.open(CACHE)).put(req, res.clone())
        return res
      })(),
    )
    return
  }

  // Íconos y manifest: primero internet; sin internet, la copia guardada.
  if (url.pathname.startsWith('/icons/') || SHELL.includes(url.pathname)) {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req)
          if (res.ok) (await caches.open(CACHE)).put(req, res.clone())
          return res
        } catch {
          return (await caches.match(req)) ?? Response.error()
        }
      })(),
    )
  }
})

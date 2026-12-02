# Pendientes de código · El Cutz

Lista de mejoras que se pueden hacer **solo con código**, sin cuentas externas ni datos del barbero.
Objetivo del proyecto: que el barbero tenga todo su trabajo en un solo lugar (página + agenda + clientes)
y no dependa de un programador para el día a día.

**Cómo usar este archivo en una sesión nueva:** abre Claude Code en esta carpeta y escribe, por ejemplo:

> Lee `docs/PENDIENTES-CODIGO.md` y haz la tarea 1. Sigue las reglas generales. Al terminar, márcala como hecha en el archivo.

Haz **una tarea por sesión** (o dos chicas). Al terminar cada una, cambia su `[ ]` por `[x]`.

---

## Cómo está hecho hoy (para ubicarse rápido)

| Archivo | Qué hace |
|---|---|
| `src/App.jsx` | Página principal. Rutas por hash: `#reservar` = página de citas, `#admin` = panel, lo demás = inicio. |
| `src/components/Booking.jsx` | Página de reservar (servicio → día → hora → datos) y "¿Ya tienes cita?" (consultar/cancelar con código + teléfono). |
| `src/components/Admin.jsx` | Panel: login, Agenda (semana + día hora por hora, deshacer, bloquear horas/días, cita a mano), Próximas, Clientes. |
| `src/lib/api.js` | **Toda** la lectura/escritura de datos. Dos modos: Supabase real o **modo prueba** (localStorage) si no hay `.env.local`. |
| `src/lib/time.js` | Fechas y horas en hora de Tijuana, horas libres (`freeSlots`), formato, links de WhatsApp. |
| `src/data/elcutz.js` | Contenido fijo: datos del negocio, servicios, horario, políticas, reglas de agenda. |
| `supabase/schema.sql` | Tablas `appointments`, `blocks`, `staff` + funciones públicas `get_busy`, `book_appointment`, `find_appointment`, `cancel_appointment`. |

## Reglas generales (aplican a todas las tareas)

1. **El modo prueba debe seguir funcionando.** Todo lo nuevo en `api.js` necesita su versión con localStorage, igual que lo existente.
2. **Seguridad de datos de clientes:** el público nunca lee tablas directo. Lo público va por funciones `security definer` con permisos mínimos; lo del barbero va por RLS con `public.is_staff()`.
3. **`schema.sql` se puede volver a correr** sin romper nada (`if not exists`, `create or replace`, `drop policy if exists`). Si una tarea cambia la base de datos, agrega el SQL ahí **y** avisa al usuario que debe volver a correrlo en Supabase.
4. **Hora de Tijuana siempre** (`booking.timeZone`). Fechas como `'AAAA-MM-DD'` y horas como `'HH:MM'`; usa las funciones de `time.js`.
5. **Todo el texto en español de México**, claro y corto. El barbero usa el panel en el celular: botones grandes, nada que necesite mouse.
6. **Verificar en el navegador** antes de terminar: `npm run build` sin errores, `npx oxlint src`, y una prueba real con Playwright (ya hay Chrome instalado: `chromium.launch({ channel: 'chrome' })`) en escritorio y en celular (390×844). El servidor de desarrollo normalmente ya está corriendo en `http://localhost:5173`.
7. Mantén el estilo visual existente (variables de `src/index.css`: fondo negro, acento rosa `--accent`, tipografías Grenze Gotisch / Anton / Inter).
8. Actualiza el `README.md` si cambia algo que el barbero o el usuario deban saber.

---

## Orden recomendado

1 → 2 → 4 → 3 → 6 → 7 → 5 → 8 → 9 → 11 → 10. Las tareas 2 y 7 dependen de la 1 y de la 6, respectivamente.

---

## [x] 1. Configuración desde el panel

**Por qué:** hoy el horario, los servicios, los precios y las políticas están en `src/data/elcutz.js`; para cambiarlos se necesita un programador. Es la mejora más importante.

**Qué hacer:**
- Nueva tabla `settings` con **una sola fila** (`id int primary key default 1 check (id = 1)`, `data jsonb not null`, `updated_at`). Contenido de `data`:
  `{ weeklyHours, services, policies, booking: { slotMinutes, daysAhead, minNoticeMinutes }, contact: { whatsapp, phone } }`.
- RLS: lectura pública (`select` para `anon` y `authenticated`; no tiene datos privados); escritura solo `is_staff()`.
- Sembrar la fila con los valores actuales de `elcutz.js` (`insert ... on conflict do nothing`).
- `api.js`: `getSettings()` y `saveSettings(data)`. Si falla o no hay fila, usar los valores de `elcutz.js` (que quedan como respaldo).
- Cargar la configuración una vez al abrir la app (un contexto de React o un hook `useSettings`) y que **todo** la use en lugar de importar directo: `Booking.jsx`, `Admin.jsx`, `App.jsx` (servicios, horario en Ubicación, políticas) y `time.js` (`hoursFor`/`freeSlots` deben recibir el horario como parámetro en vez de importarlo).
- Nueva pestaña **"Ajustes"** en el panel (agregar a `TABS` y al menú de abajo con un ícono):
  - Horario: por cada día, abierto/cerrado + hora de abrir y cerrar.
  - Servicios: lista editable (nombre, precio, duración en minutos, descripción), agregar, quitar, reordenar con flechas ↑↓.
  - Políticas: lista de textos editable.
  - Reglas: cada cuánto empieza una cita, días hacia adelante, anticipación mínima.
  - WhatsApp y teléfono del negocio.
  - Un solo botón "Guardar cambios" con confirmación; avisar si hay cambios sin guardar.
- **Seguridad extra (importante):** que `book_appointment` tome el precio y la duración desde `settings` buscando por nombre de servicio, en vez de confiar en lo que manda el navegador (hoy alguien podría mandar un precio falso). Si el servicio no existe, error "Ese servicio ya no está disponible."
- Validar también en `book_appointment` que la hora caiga dentro del horario del día.

**Listo cuando:** cambio el precio del corte y cierro los lunes desde el panel → la página pública lo refleja al recargar, sin tocar código, en modo prueba y con Supabase.

---

## [ ] 2. Duración distinta por servicio

**Depende de:** 1.

**Por qué:** hoy todo dura 60 min. Si una ceja toma 40 o un combo 90, se pierden citas o se enciman.

**Qué hacer:**
- Con la tarea 1, cada servicio ya tiene su duración editable. Ajustar `booking.slotMinutes` por defecto a 30 (o 15) para que las citas puedan empezar en medias horas.
- Revisar `freeSlots` en `time.js`: ya descarta horas que no caben antes del cierre o que chocan con otras citas; confirmar con pruebas (servicio de 90 min a las 6:00 PM con cierre a las 7:00 PM no debe aparecer).
- Agenda del panel: hoy las filas son de `slotMinutes`; con 30 min salen muchas filas. Mostrar las citas con su duración real (una cita de 90 min ocupa visualmente su espacio) y agrupar los huecos libres seguidos en un solo renglón tipo "Libre de 2:00 a 4:30 PM · + Cita".
- En la página pública, mostrar la duración en cada servicio ("40 min", "1 h 30 min").

**Listo cuando:** hay servicios de 40 y 90 minutos, la página solo ofrece horas donde caben y el panel se lee claro en el celular.

---

## [x] 3. Mover una cita (panel y cliente)

**Por qué:** hoy, para cambiar una cita, hay que cancelarla y crear otra.

**Qué hacer:**
- Panel: botón **"Mover"** en `ApptCard` → diálogo con día y hora (mostrar solo horas libres para la duración de esa cita, reutilizando `freeSlots` + `getBusy`, excluyendo la propia cita). `api.moveAppointment(id, day, start_time)` recalcula `end_time`. Error claro si choca ("Ya hay otra cita a esa hora."). Toast con "Deshacer", como los demás cambios.
- Cliente: en "¿Ya tienes cita?" agregar **"Cambiar día u hora"** además de cancelar. Nueva función SQL `reschedule_appointment(p_code, p_phone, p_day, p_start)`, `security definer`, misma regla de 24 h que `cancel_appointment`, mismas validaciones que `book_appointment` (horario, bloqueos, pasado, empalme). El selector de día/hora debe ser el mismo componente que el de reservar (extraerlo de `Booking.jsx` para reutilizarlo).
- Modo prueba para ambas.

**Listo cuando:** el barbero mueve una cita en dos toques y un cliente cambia la suya con su código, y ninguna de las dos cosas permite encimar citas.

---

## [x] 4. El panel como app en el celular (PWA)

**Por qué:** que el barbero tenga un ícono en su pantalla de inicio que abra directo su agenda.

**Qué hacer:**
- `public/admin.webmanifest` con `name: "El Cutz · Panel"`, `short_name: "El Cutz"`, `start_url: "/#admin"`, `display: "standalone"`, `background_color` y `theme_color` `#0D0D0D`, íconos de 192 y 512 px (también `maskable`).
- Íconos PNG: generarlos desde `public/favicon.svg` con un script (por ejemplo, `npx sharp-cli` o `sips` de macOS) y guardarlos en `public/icons/`. Incluir `apple-touch-icon` de 180 px.
- El manifest solo debe aplicar al panel: agregar/cambiar el `<link rel="manifest">` desde `Admin.jsx` al montarse, para que un cliente que instale la página pública no caiga en el login.
- Meta tags para iPhone: `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style`, `apple-mobile-web-app-title`.
- Service worker mínimo (`public/sw.js`): caché del "cascarón" de la app para que abra rápido y muestre "Sin conexión" si no hay internet. **Nunca** guardar en caché las respuestas de Supabase.
- En el panel, una tarjeta "Instala el panel en tu celular" con instrucciones para Android (botón con `beforeinstallprompt`) y para iPhone (Compartir → Agregar a inicio), que se pueda cerrar y no vuelva a salir.

**Listo cuando:** Chrome marca la app como instalable (revisar en DevTools → Application → Manifest) y al abrirla desde el ícono entra directo al panel.

---

## [x] 5. Reportes ("Números")

**Por qué:** que el barbero sepa cuánto gana y cuándo trabaja más, sin libreta.

**Qué hacer:**
- Nueva pestaña **"Números"** en el panel.
- Periodo: Esta semana / Este mes / Mes pasado / personalizado.
- Tarjetas: ingresos (citas terminadas), citas terminadas, ticket promedio, porcentaje de faltas, clientes nuevos y clientes que regresan.
- Gráficas sencillas con CSS/SVG, sin librerías pesadas: ingresos por día, servicios más vendidos y horas/días con más citas (mapa de calor semana × hora).
- Comparación contra el periodo anterior ("+12 % vs. semana pasada").
- Calcular todo en el navegador a partir de `listAppointments(from, to)`.

**Listo cuando:** con datos de prueba (crear un script o botón en modo prueba que genere ~2 meses de citas falsas) las cifras cuadran al revisarlas a mano.

---

## [x] 6. Ficha por cliente

**Por qué:** recordar cómo le gusta el corte a cada quien sin depender de la memoria.

**Qué hacer:**
- Nueva tabla `clients` (`phone text primary key`, `notes text`, `flag text check (flag in ('ninguno','pedir_deposito','no_reservar'))`, `updated_at`). RLS: solo `is_staff()`.
- En la pestaña Clientes, tocar un renglón abre una **ficha**: nombre, teléfono (WhatsApp/llamar), notas editables ("fade #1, raya izquierda, no le gusta muy corto arriba"), historial completo de citas con su estado, total gastado y faltas.
- En `ApptCard` (Agenda y Próximas) mostrar la nota del cliente en chiquito y un distintivo si es **cliente nuevo** (primera cita) o si tiene faltas.
- Desde la ficha: "Nueva cita para este cliente" (abre `ManualDialog` con nombre y teléfono ya llenos).
- En `ManualDialog`, autocompletar el nombre al escribir un teléfono que ya existe.

**Listo cuando:** dejo una nota en un cliente y la veo en su siguiente cita dentro de la agenda.

---

## [x] 7. Control de clientes que faltan

**Depende de:** 6.

**Qué hacer:**
- En la ficha del cliente, selector: *Normal* / *Pedir depósito* / *No puede reservar en línea*.
- Sugerencia automática: si un cliente lleva 2 o más faltas, mostrar un aviso en su ficha y en la Agenda ("Juan ya faltó 2 veces").
- `book_appointment` revisa `clients.flag`:
  - `no_reservar` → error "Para reservar, escríbenos por WhatsApp." (sin decir que está bloqueado).
  - `pedir_deposito` → la cita se crea, pero el panel la muestra con la etiqueta "Pedir depósito" para que el barbero le escriba. (El cobro automático es otra tarea, que necesita Mercado Pago o Stripe del usuario.)

---

## [ ] 8. Lista de espera

**Qué hacer:**
- Tabla `waitlist` (`id`, `day`, `service`, `client_name`, `client_phone`, `created_at`, `status`). Función pública `join_waitlist(...)` con límites: máximo 1 por teléfono y día, y solo días futuros.
- En la página de reservar, cuando un día está lleno: botón **"Avísame si se libera un lugar"** con nombre y teléfono.
- En el panel: en la Agenda, un aviso "3 personas en lista de espera" con nombres y botón de WhatsApp con el mensaje listo ("Se liberó un lugar el martes a las 4:00 PM, ¿lo quieres?"). Al cancelar una cita, el toast debe recordar que hay gente esperando.
- Marcar como "avisado" o "agendado" y quitar de la lista.

---

## [ ] 9. Pedir reseña en Google

**Qué hacer:**
- Campo `googleReviewUrl` en Ajustes (tarea 1). Mientras esté vacío, la función no aparece; el link lo consigue el usuario desde su Perfil de Negocio.
- Al marcar una cita como **Terminada**, el toast ofrece "Pedir reseña", que abre WhatsApp con el mensaje: "Gracias por venir, {nombre}. Si te gustó tu corte, nos ayudas mucho con una reseña: {link}".
- Guardar que ya se le pidió (columna `review_asked_at` en `appointments`) para no pedírsela dos veces al mismo cliente en el mismo mes.

---

## [ ] 10. Vista de semana completa (opcional)

El panel ya tiene un selector de semana con el número de citas por día. Esta tarea agrega una vista tipo calendario (7 columnas × horas) solo en pantallas anchas (computadora o tablet), con las citas como bloques de color según su estado. Al tocar una cita se abre su detalle. En el celular se queda la vista por día. Es la de menor prioridad.

---

## [ ] 11. Página pública: Google y velocidad

**Qué hacer:**
- Datos estructurados JSON-LD tipo `HairSalon` en `index.html` (nombre, dirección, horario, teléfono, servicios con precio). Generarlos a partir de la configuración.
- `robots.txt` y `sitemap.xml` en `public/` (el dominio queda como variable o `TODO` hasta que exista).
- Optimizar fotos: convertir `public/fotos/*.jpg` a WebP con tamaños para celular y computadora (`<picture>` con `srcset`), y precargar la foto de portada.
- El mapa de Google solo se carga cuando se acerca a la pantalla (ya tiene `loading="lazy"`; confirmar que no frena la carga).
- Título y descripción propios para `#reservar` (actualizar `document.title` al cambiar de página).
- Revisar con Lighthouse (Chrome DevTools) y dejar Rendimiento, Accesibilidad y SEO en 90 o más en celular.

---

## Fuera de esta lista (necesitan algo del usuario)

No se pueden terminar solo con código. Se harán cuando el usuario consiga lo necesario:
- Conectar Supabase y publicar en Netlify o Vercel (cuentas del usuario).
- Avisos de cita nueva al celular del barbero (bot de Telegram o cuenta de Resend).
- Cobrar el depósito en línea (Mercado Pago o Stripe).
- Recordatorios automáticos por correo, SMS o WhatsApp.
- Dominio propio y Perfil de Negocio en Google.
- Teléfono real, horario real, textos y fotos originales.

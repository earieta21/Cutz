# El Cutz · página web

Página propia de El Cutz (barbería en Tijuana). React + Vite, sin servidor: se publica como sitio estático.

## Cómo correrla

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # genera dist/ para publicar
```

## Cambiar contenido

**Horario, servicios, precios, duraciones, políticas, reglas de la agenda, WhatsApp y teléfono**
se cambian desde el panel, pestaña **Ajustes** (`/#admin`), sin tocar código. Se guardan en la tabla
`settings` (o en el navegador, en modo prueba) y la página los muestra al instante.

El resto del contenido (nombre, dirección, textos de portada, fotos) está en
[`src/data/elcutz.js`](src/data/elcutz.js). Los horarios, servicios y políticas de ese archivo solo son
el **respaldo** que se usa si todavía no hay Ajustes guardados. Lo marcado `TODO` falta confirmarlo con El Cutz.

Las fotos están en `public/fotos/`. Para cambiar una, reemplaza el archivo con el mismo nombre.

## Reservas (agenda propia, sin otra app)

- **Clientes**: la página *Agenda tu cita* (`/#reservar`, aparte de la principal; ahí llevan todos los botones de "Agendar") muestra solo las horas libres según el
  horario (`weeklyHours`), las citas ya tomadas y los bloqueos. Al confirmar reciben un código
  con el que pueden consultar, **cambiar de día u hora** o cancelar (hasta 24 h antes).
- **El Cutz**: el panel está en **`/#admin`** (se puede instalar como app en el celular, ver abajo).
  - *Agenda*: selector de la semana (con cuántas citas hay cada día), resumen de lo cobrado y lo
    pendiente, la cita que está en la silla o la que sigue, aviso de citas sin marcar y el día hora
    por hora. Marcar terminó / no vino / cancelar (con "Deshacer"), recordatorio por WhatsApp,
    agregar citas a mano (llamadas o gente sin cita), **mover una cita** a otro día u hora (solo
    ofrece horas libres; con "Deshacer"), bloquear una hora o el día entero.
  - *Próximas*: todas las citas pendientes de los siguientes 60 días.
  - *Clientes*: historial por teléfono: visitas, gasto, última visita, faltas. Al tocar un cliente se
    abre su **ficha**: notas ("fade #1, raya izquierda…"), historial completo, total gastado, faltas,
    WhatsApp / llamar y "Nueva cita para este cliente". La nota se ve en cada cita suya en la agenda,
    junto con las marcas *Cliente nuevo* (primera cita) y *Faltó N veces*. Al agregar una cita a mano,
    escribir el teléfono de alguien que ya vino llena su nombre solo.
  - **Clientes que faltan**: en la ficha se elige *Normal*, *Pedir depósito* o *No puede reservar en
    línea*. Si alguien ya faltó 2 veces, la ficha lo sugiere y la Agenda avisa ("Juan ya faltó 2 veces").
    Con *Pedir depósito* sí puede reservar, pero su cita sale con la etiqueta *Pedir depósito* para
    escribirle (el cobro en línea todavía no existe). Con *No puede reservar en línea* la página le dice
    "Para reservar, escríbenos por WhatsApp." (no se le dice que está bloqueado) y tampoco puede
    cambiar su cita por su cuenta.
  - *Números*: ingresos (solo citas terminadas), citas terminadas, ticket promedio, % de faltas,
    clientes nuevos y que regresan, para esta semana, este mes, el mes pasado u otras fechas,
    comparado con el periodo anterior. Gráficas de ingresos por día, servicios más vendidos y días/horas
    con más citas. En modo prueba hay un botón para generar ~2 meses de citas falsas (y borrarlas).
- Nunca se pueden encimar dos citas: lo garantiza la base de datos aunque dos personas reserven al mismo tiempo.
- *Ajustes*: horario por día, servicios (nombre, precio, duración, descripción y orden), cada cuánto
  empiezan las citas, días hacia adelante, anticipación mínima, políticas y contacto.
- La base de datos toma el **precio y la duración de los Ajustes** (no de lo que mande el navegador) y
  rechaza reservas fuera del horario, en días cerrados o fuera de los días permitidos. Las citas que el
  barbero agrega a mano no tienen esas restricciones.

### El panel como app en el celular
Al abrir `/#admin` en el celular sale la tarjeta *Instala el panel en tu celular*:
- **Android (Chrome)**: botón *Instalar* (o menú ⋮ → *Instalar app*).
- **iPhone (Safari)**: *Compartir* → *Agregar a inicio*.

El ícono abre directo el panel, sin barra del navegador. Solo el panel es instalable: la página
pública no ofrece instalarse. El service worker (`public/sw.js`) guarda únicamente el "cascarón"
(HTML, JS, CSS, íconos) para que abra rápido; **nunca** guarda datos de Supabase. Sin internet,
el panel avisa *Sin conexión*. Solo se activa en la versión publicada (`npm run build`), no en
`npm run dev`. Los íconos salen de `public/icons/icon.svg`; para regenerarlos: `sh scripts/make-icons.sh` (macOS).

### Modo prueba
Sin base de datos conectada todo funciona, pero las citas se guardan solo en el navegador donde se
hicieron (sirve para probar, no para clientes reales). La página lo avisa con un recuadro.

### Conectar la base de datos (una sola vez, gratis)
1. Crea una cuenta y un proyecto en [supabase.com](https://supabase.com) (región: West US).
2. En **SQL Editor → New query** pega todo [`supabase/schema.sql`](supabase/schema.sql) y dale **Run**.
   Cada vez que cambie ese archivo, vuelve a correrlo completo: no borra nada.
3. En **Authentication → Users → Add user** crea el usuario del barbero (correo y contraseña,
   marca *Auto confirm*).
4. Corre en el SQL Editor (con ese correo):
   `insert into public.staff (user_id) select id from auth.users where email = 'CORREO';`
5. En **Authentication → Sign In / Providers** desactiva *Allow new users to sign up*.
6. Copia `.env.example` como `.env.local` y pon la *Project URL* y la *anon public key*
   (Project Settings → API). Donde publiques la página (Netlify, Vercel…) agrega esas mismas dos variables.
7. `npm run build` y publica `dist/`.

Los datos de los clientes solo los puede leer quien esté en la tabla `staff`; la página pública
solo ve qué horas están ocupadas.

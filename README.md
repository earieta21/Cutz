# El Cutz · página web

Página propia de El Cutz (barbería en Tijuana). React + Vite, sin servidor: se publica como sitio estático.

## Cómo correrla

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # genera dist/ para publicar
```

## Cambiar contenido

Todo el contenido (textos, precios, horario, políticas, fotos, reglas de la agenda) está en
[`src/data/elcutz.js`](src/data/elcutz.js). Lo marcado `TODO` falta confirmarlo con El Cutz.

Las fotos están en `public/fotos/`. Para cambiar una, reemplaza el archivo con el mismo nombre.

## Reservas (agenda propia, sin otra app)

- **Clientes**: la página *Agenda tu cita* (`/#reservar`, aparte de la principal; ahí llevan todos los botones de "Agendar") muestra solo las horas libres según el
  horario (`weeklyHours`), las citas ya tomadas y los bloqueos. Al confirmar reciben un código
  con el que pueden consultar o cancelar (hasta 24 h antes).
- **El Cutz**: el panel está en **`/#admin`** (guárdalo en favoritos del celular).
  - *Agenda*: el día hora por hora, con lo cobrado y lo pendiente. Marcar completada / no asistió /
    cancelar, mandar recordatorio por WhatsApp, agregar citas a mano (llamadas o gente sin cita),
    bloquear una hora o el día entero.
  - *Próximas*: todas las citas pendientes de los siguientes 60 días.
  - *Clientes*: historial por teléfono: visitas, gasto, última visita, faltas.
- Nunca se pueden encimar dos citas: lo garantiza la base de datos aunque dos personas reserven al mismo tiempo.
- Ajustes (cada cuánto empiezan las citas, días hacia adelante, anticipación mínima) en `booking` dentro de `src/data/elcutz.js`.

### Modo prueba
Sin base de datos conectada todo funciona, pero las citas se guardan solo en el navegador donde se
hicieron (sirve para probar, no para clientes reales). La página lo avisa con un recuadro.

### Conectar la base de datos (una sola vez, gratis)
1. Crea una cuenta y un proyecto en [supabase.com](https://supabase.com) (región: West US).
2. En **SQL Editor → New query** pega todo [`supabase/schema.sql`](supabase/schema.sql) y dale **Run**.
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

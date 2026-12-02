import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { shop } from '../data/elcutz.js'
import { getSettings, useSettings } from '../lib/settings.js'
import * as api from '../lib/api.js'
import Numbers from './Numbers.jsx'
import Settings from './Settings.jsx'
import { useDays, useSlots } from '../lib/useSlots.js'
import { DayPicker, TimePicker } from './SlotPicker.jsx'
import InstallCard from './InstallCard.jsx'
import { useOnline, usePanelApp } from '../lib/pwa.js'
import {
  addDays,
  dayParts,
  formatDate,
  formatTime,
  fromMinutes,
  hoursFor,
  nowLocal,
  prettyPhone,
  toMinutes,
  waLink,
  weekday,
} from '../lib/time.js'

const STATUS = {
  confirmada: { label: 'Confirmada', cls: 'st-confirmada' },
  completada: { label: 'Terminada', cls: 'st-completada' },
  no_asistio: { label: 'No vino', cls: 'st-no' },
  cancelada: { label: 'Cancelada', cls: 'st-cancelada' },
}
// Lo que dice el aviso de "Deshacer" después de cambiar una cita.
const DONE_TEXT = {
  completada: 'marcada como terminada',
  no_asistio: 'marcada como "no vino"',
  cancelada: 'cancelada',
  confirmada: 'regresada a pendiente',
}
const ACTIVE = ['confirmada', 'completada']
// Control de clientes que faltan (ficha del cliente).
const FLAGS = {
  ninguno: { label: 'Normal', help: 'Reserva en línea como cualquiera.' },
  pedir_deposito: {
    label: 'Pedir depósito',
    help: 'Puede reservar, pero sus citas salen con la etiqueta "Pedir depósito" para que le escribas.',
  },
  no_reservar: {
    label: 'No puede reservar en línea',
    help: 'Si intenta reservar, la página le dice "Para reservar, escríbenos por WhatsApp." No se le dice que está bloqueado.',
  },
}
const MANY_NO_SHOWS = 2 // a partir de aquí se sugiere pedir depósito
const timesText = (n) => (n === 1 ? '1 vez' : `${n} veces`)
const money = (n) => `$${n.toLocaleString('es-MX')}`
const firstName = (name) => name.split(' ')[0]

const reminderText = (a) =>
  `Hola ${firstName(a.client_name)}, te recordamos tu cita en ${shop.name}: ${a.service}, ${formatDate(a.day)} a las ${formatTime(a.start_time)}. ${shop.address}. ¡Te esperamos!`

/** Lunes de la semana de una fecha. */
const weekStartOf = (date) => addDays(date, -((weekday(date) + 6) % 7))

/** ¿Ya empezó la cita? (para saber si tiene sentido marcarla como terminada). */
const hasStarted = (a, now) => a.day < now.date || (a.day === now.date && toMinutes(a.start_time) <= now.minutes)

function inText(minutes) {
  if (minutes < 60) return `en ${minutes} min`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `en ${h} h${m ? ` ${m} min` : ''}`
}

/** Hora actual que se actualiza sola cada 30 s. */
function useNow() {
  const [now, setNow] = useState(nowLocal)
  useEffect(() => {
    const id = setInterval(() => setNow(nowLocal()), 30_000)
    return () => clearInterval(id)
  }, [])
  return now
}

/** Recarga cada minuto y al volver a la pestaña (p. ej. al desbloquear el celular). */
function useAutoReload(load) {
  useEffect(() => {
    load()
    const id = setInterval(load, 60_000)
    const onShow = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onShow)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [load])
}

/** "Mover" una cita: abre el diálogo y, al guardar, avisa con "Deshacer". */
function useMove(load, notify) {
  const [target, setTarget] = useState(null)
  const dialog = target && (
    <MoveDialog
      a={target}
      onClose={() => setTarget(null)}
      onSave={async (day, start_time) => {
        const prev = target
        await api.moveAppointment(prev.id, day, start_time)
        setTarget(null)
        await load()
        notify({
          text: `${firstName(prev.client_name)}: movida al ${formatDate(day)} a las ${formatTime(start_time)}`,
          undo: async () => {
            await api.moveAppointment(prev.id, prev.day, prev.start_time)
            await load()
          },
        })
      }}
    />
  )
  return [setTarget, dialog]
}

export default function Admin() {
  const [session, setSession] = useState(undefined)
  const [err, setErr] = useState('')
  usePanelApp()

  useEffect(() => {
    api
      .getSession()
      .then(setSession)
      .catch((e) => {
        setErr(e.message)
        setSession(null)
      })
  }, [])

  if (session === undefined) return <div className="admin-loading muted">Cargando…</div>
  if (!session) return <Login initialError={err} onDone={setSession} />
  return <Panel session={session} onLogout={() => api.signOut().then(() => setSession(null))} />
}

function Login({ onDone, initialError }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(initialError)
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      onDone(await api.signIn(email, password))
    } catch (e2) {
      setError(e2.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="login-wrap">
      <form className="card login" onSubmit={submit}>
        <span className="wordmark" style={{ fontSize: 40 }}>
          el<span className="accent">cutz</span>
        </span>
        <h1 className="h3-plain">Panel de citas</h1>
        {api.DEMO ? (
          <p className="notice">Modo prueba: entra sin contraseña. Conecta la base de datos para proteger el panel.</p>
        ) : (
          <>
            <label className="field">
              <span>Correo</span>
              <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="field">
              <span>Contraseña</span>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-accent" disabled={busy}>
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
        <a className="muted small" href="#inicio">
          ← Volver a la página
        </a>
      </form>
    </main>
  )
}

/* ------------------------------ Íconos ------------------------------ */

const ICONS = {
  agenda: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  proximas: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  clientes: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  numeros: 'M18 20V10M12 20V4M6 20v-6M3 20h18',
  ajustes:
    'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
}

function Icon({ name }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  )
}

/* ------------------------------ Clientes (datos compartidos) ------------------------------ */

/**
 * Historial de un año + fichas (notas y marca), agrupados por teléfono.
 * Lo usan la pestaña Clientes, la ficha, las tarjetas de cita y el autocompletado de "Agregar cita".
 */
const BookCtx = createContext({ byPhone: new Map(), cards: new Map(), reload: () => {}, open: () => {} })
const useBook = () => useContext(BookCtx)
const apptKey = (a) => `${a.day} ${a.start_time}`

function buildClients(history, cards) {
  const today = nowLocal().date
  const map = new Map()
  for (const a of history) {
    const c = map.get(a.client_phone) ?? {
      phone: a.client_phone,
      name: a.client_name,
      notes: '',
      flag: 'ninguno',
      visits: 0,
      noShows: 0,
      spent: 0,
      last: null,
      next: null,
      first: null, // primera cita no cancelada, para saber si alguien es cliente nuevo
      appts: [],
    }
    c.name = a.client_name // la lista viene en orden: se queda el nombre más reciente
    c.appts.push(a)
    if (a.status === 'completada') {
      c.visits++
      c.spent += a.price
      if (!c.last || a.day > c.last) c.last = a.day
    }
    if (a.status === 'no_asistio') c.noShows++
    if (a.status !== 'cancelada' && (!c.first || apptKey(a) < c.first)) c.first = apptKey(a)
    if (a.status === 'confirmada' && a.day >= today && (!c.next || apptKey(a) < apptKey(c.next))) c.next = a
    map.set(a.client_phone, c)
  }
  for (const card of cards) {
    const c = map.get(card.phone)
    if (c) Object.assign(c, { notes: card.notes ?? '', flag: card.flag ?? 'ninguno' })
  }
  return { byPhone: map, cards: new Map(cards.map((c) => [c.phone, c])) }
}

function useClientBook() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick((t) => t + 1), [])
  useEffect(() => {
    let stale = false
    Promise.all([api.listHistory(), api.listClients()])
      .then(([history, cards]) => {
        if (stale) return
        setData(buildClients(history, cards))
        setError('')
      })
      .catch((e) => !stale && setError(e.message))
    return () => {
      stale = true
    }
  }, [tick])
  return { byPhone: data?.byPhone ?? new Map(), cards: data?.cards ?? new Map(), loaded: !!data, error, reload }
}

/** ¿Es la primera cita de este cliente? */
const isFirstVisit = (a, c) => !c?.first || apptKey(a) <= c.first

/** Siguiente hora en punto de hoy, para empezar una cita nueva. */
function nextHour(now) {
  const h = hoursFor(now.date)
  const t = Math.ceil(now.minutes / 60) * 60
  if (!h) return '10:00'
  return fromMinutes(Math.min(Math.max(t, toMinutes(h.open)), toMinutes(h.close) - 60))
}

/* ------------------------------ Panel ------------------------------ */

const TABS = [
  ['agenda', 'Agenda'],
  ['proximas', 'Próximas'],
  ['clientes', 'Clientes'],
  ['numeros', 'Números'],
  ['ajustes', 'Ajustes'],
]

function Panel({ session, onLogout }) {
  const [tab, setTab] = useState('agenda')
  const [day, setDay] = useState(() => nowLocal().date)
  const [toast, setToast] = useState(null)
  const [sheet, setSheet] = useState(null) // teléfono del cliente cuya ficha está abierta
  const [manualFor, setManualFor] = useState(null) // cliente para "Nueva cita" desde la ficha
  const [rev, setRev] = useState(0) // al subir, la Agenda se vuelve a montar y recarga (p. ej. cita nueva desde la ficha)
  const timer = useRef(null)
  const settingsDirty = useRef(false) // cambios sin guardar en Ajustes
  const online = useOnline()
  const clientBook = useClientBook()
  const book = useMemo(() => ({ ...clientBook, open: setSheet }), [clientBook])

  const notify = useCallback((t) => {
    clearTimeout(timer.current)
    setToast(t)
    timer.current = setTimeout(() => setToast(null), 7000)
  }, [])

  function go(id) {
    if (id !== tab && settingsDirty.current && !confirm('Tienes cambios sin guardar en Ajustes. ¿Salir sin guardar?')) return
    setTab(id)
    window.scrollTo(0, 0)
  }

  async function undo() {
    const t = toast
    setToast(null)
    try {
      await t.undo()
    } catch (e) {
      notify({ text: e.message })
    }
  }

  return (
    <BookCtx.Provider value={book}>
    <div className="admin">
      <header className="site-header">
        <div className="container header-row">
          <span className="wordmark" style={{ fontSize: 32 }}>
            el<span className="accent">cutz</span> <span className="admin-tag">panel</span>
          </span>
          <nav className="tabs tabs-top" aria-label="Secciones del panel">
            {TABS.map(([id, label]) => (
              <button key={id} type="button" className={`tab ${tab === id ? 'tab-on' : ''}`} onClick={() => go(id)}>
                {label}
              </button>
            ))}
          </nav>
          <div className="row">
            <a className="btn btn-outline hide-mobile" href="#inicio">
              Ver página
            </a>
            <button type="button" className="btn btn-outline" onClick={onLogout} title={session.email}>
              Salir
            </button>
          </div>
        </div>
      </header>

      <main className="container admin-main">
        {api.DEMO && (
          <p className="notice">Modo prueba: los datos viven solo en este navegador. Ver README para conectar la base de datos.</p>
        )}
        {!online && (
          <p className="offline" role="status">
            Sin conexión. Lo que ves puede no estar al día; se actualiza solo al volver el internet.
          </p>
        )}
        {tab === 'agenda' && <InstallCard />}
        {tab === 'agenda' && <Agenda key={rev} day={day} setDay={setDay} notify={notify} />}
        {tab === 'proximas' && (
          <Upcoming
            notify={notify}
            openDay={(d) => {
              setDay(d)
              go('agenda')
            }}
          />
        )}
        {tab === 'clientes' && <Clients />}
        {tab === 'numeros' && <Numbers onDataChange={book.reload} />}
        {tab === 'ajustes' && <Settings notify={notify} dirtyRef={settingsDirty} />}
      </main>

      {/* En el celular las secciones van abajo, donde llega el pulgar. */}
      <nav className="bottom-nav" aria-label="Secciones del panel">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" className={tab === id ? 'on' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)}>
            <Icon name={id} />
            {label}
          </button>
        ))}
      </nav>

      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          {toast.undo && (
            <button type="button" className="toast-undo" onClick={undo}>
              Deshacer
            </button>
          )}
        </div>
      )}

      {sheet && (
        <ClientSheet
          key={sheet}
          phone={sheet}
          onClose={() => setSheet(null)}
          onNewAppt={(c) => {
            setSheet(null)
            setManualFor(c)
          }}
          notify={notify}
        />
      )}

      {manualFor && (
        <ManualDialog
          day={nowLocal().date}
          time={nextHour(nowLocal())}
          client={manualFor}
          onClose={() => setManualFor(null)}
          onSave={async (input) => {
            await api.addManualAppointment(input)
            setManualFor(null)
            setDay(input.day)
            setRev((r) => r + 1)
            go('agenda')
            book.reload()
            notify({ text: `Cita de ${firstName(input.client_name)} guardada` })
          }}
        />
      )}
    </div>
    </BookCtx.Provider>
  )
}

/* ------------------------------ Agenda ------------------------------ */

function Agenda({ day, setDay, notify }) {
  const book = useBook()
  const now = useNow()
  const today = now.date
  const weekStart = weekStartOf(day)
  const weekEnd = addDays(weekStart, 6)
  const [appts, setAppts] = useState([])
  const [blocks, setBlocks] = useState([])
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(null) // hora para una cita manual
  const [blockingDay, setBlockingDay] = useState(false)
  const [showCancelled, setShowCancelled] = useState(false)

  // Se carga la semana completa: así el selector de días muestra cuántas citas hay en cada uno.
  const load = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([api.listAppointments(weekStart, weekEnd), api.listBlocks(weekStart, weekEnd)])
      setAppts(a)
      setBlocks(b)
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [weekStart, weekEnd])

  useAutoReload(load)
  const [startMove, moveDialog] = useMove(load, notify)

  async function run(fn) {
    try {
      await fn()
      await load()
    } catch (e) {
      setError(e.message)
    }
  }

  async function changeStatus(a, status) {
    const prev = a.status
    try {
      await api.setStatus(a.id, status)
      await load()
      book.reload()
      notify({
        text: `${firstName(a.client_name)}: ${DONE_TEXT[status]}`,
        undo: async () => {
          await api.setStatus(a.id, prev)
          await load()
          book.reload()
        },
      })
    } catch (e) {
      setError(e.message)
    }
  }

  const dayAppts = appts.filter((a) => a.day === day)
  const dayBlocks = blocks.filter((b) => b.day === day)
  const hours = hoursFor(day)
  const active = dayAppts.filter((a) => a.status !== 'cancelada')
  const cancelled = dayAppts.filter((a) => a.status === 'cancelada')
  const fullBlock = dayBlocks.find((b) => !b.start_time)
  const partialBlocks = dayBlocks.filter((b) => b.start_time)
  const isToday = day === today

  // Filas: cada hora del horario + citas fuera de horario.
  const rows = []
  const used = new Set()
  if (hours) {
    for (let t = toMinutes(hours.open); t < toMinutes(hours.close); t += getSettings().booking.slotMinutes) {
      const end = t + getSettings().booking.slotMinutes
      const here = active.filter((a) => toMinutes(a.start_time) >= t && toMinutes(a.start_time) < end)
      here.forEach((a) => used.add(a.id))
      const covered = active.some((a) => ACTIVE.includes(a.status) && toMinutes(a.start_time) < t && toMinutes(a.end_time) > t)
      const block = partialBlocks.find((b) => toMinutes(b.start_time) < end && toMinutes(b.end_time) > t)
      const past = day < today || (isToday && end <= now.minutes)
      const current = isToday && t <= now.minutes && now.minutes < end
      rows.push({ t, here, covered, block, past, current })
    }
  }
  active
    .filter((a) => !used.has(a.id))
    .forEach((a) => rows.push({ t: toMinutes(a.start_time), here: [a], covered: false, block: null, past: false, current: false }))
  rows.sort((x, y) => x.t - y.t)

  const done = dayAppts.filter((a) => a.status === 'completada')
  const pending = dayAppts.filter((a) => a.status === 'confirmada')
  const noShow = dayAppts.filter((a) => a.status === 'no_asistio')

  // Lo más importante de hoy: quién está en la silla o quién sigue, y qué falta marcar.
  const inChair = isToday && pending.find((a) => toMinutes(a.start_time) <= now.minutes && toMinutes(a.end_time) > now.minutes)
  const next = isToday && pending.find((a) => toMinutes(a.start_time) > now.minutes)
  const unmarked = pending.filter((a) => hasStarted(a, now) && a !== inChair)
  // Citas pendientes de clientes que suelen faltar o a los que hay que pedir depósito.
  const risky = pending
    .map((a) => {
      const c = book.byPhone.get(a.client_phone)
      return { a, noShows: c?.noShows ?? 0, deposit: book.cards.get(a.client_phone)?.flag === 'pedir_deposito' }
    })
    .filter((r) => r.deposit || r.noShows >= MANY_NO_SHOWS)

  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))

  return (
    <div className="stack-24">
      {/* Selector de día */}
      <div className="stack-8">
        <div className="week" role="group" aria-label="Elegir día">
          <button type="button" className="week-arrow" aria-label="Semana anterior" onClick={() => setDay(addDays(day, -7))}>
            ‹
          </button>
          {days.map((d) => {
            const p = dayParts(d)
            const n = appts.filter((a) => a.day === d && a.status !== 'cancelada').length
            const off = !hoursFor(d) || blocks.some((b) => b.day === d && !b.start_time)
            return (
              <button
                key={d}
                type="button"
                className={`wday ${d === day ? 'wday-on' : ''} ${d === today ? 'wday-today' : ''} ${off ? 'wday-off' : ''}`}
                aria-pressed={d === day}
                aria-label={`${formatDate(d)}, ${n} citas`}
                onClick={() => setDay(d)}
              >
                <span className="wday-name">{d === today ? 'Hoy' : p.short}</span>
                <strong className="wday-num">{p.num}</strong>
                <span className="wday-count">{n > 0 ? n : off ? '–' : ''}</span>
              </button>
            )
          })}
          <button type="button" className="week-arrow" aria-label="Semana siguiente" onClick={() => setDay(addDays(day, 7))}>
            ›
          </button>
        </div>
        <div className="agenda-head">
          <h1 className="display h2">{isToday ? 'Hoy' : formatDate(day)}</h1>
          <div className="row">
            {!isToday && (
              <button type="button" className="btn btn-sm btn-outline" onClick={() => setDay(today)}>
                Ir a hoy
              </button>
            )}
            <label className="date-jump">
              <span className="sr-only">Ir a una fecha</span>
              <input type="date" className="date-input" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
            </label>
          </div>
        </div>
      </div>

      {/* Resumen en una línea */}
      <div className="card summary">
        <div>
          <strong>{pending.length + done.length + noShow.length}</strong>
          <span>citas</span>
        </div>
        <div>
          <strong className="ok">{money(done.reduce((s, a) => s + a.price, 0))}</strong>
          <span>cobrado</span>
        </div>
        <div>
          <strong>{money(pending.reduce((s, a) => s + a.price, 0))}</strong>
          <span>por cobrar</span>
        </div>
        {noShow.length > 0 && (
          <div>
            <strong className="warn">{noShow.length}</strong>
            <span>no vinieron</span>
          </div>
        )}
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {/* Ahora / siguiente */}
      {isToday && (inChair || next) && (
        <section className="focus stack-8" aria-label="Cita actual">
          <h2 className="focus-label">
            {inChair ? 'En la silla ahora' : `Sigue ${inText(toMinutes(next.start_time) - now.minutes)}`}
          </h2>
          <ApptCard
            a={inChair || next}
            now={now}
            big
            onStatus={(s) => changeStatus(inChair || next, s)}
            onMove={() => startMove(inChair || next)}
          />
        </section>
      )}
      {isToday && !inChair && !next && hours && !fullBlock && (
        <p className="card focus-empty">{done.length ? 'Ya no quedan citas por hoy. ¡Buen día!' : 'No hay más citas por hoy.'}</p>
      )}

      {unmarked.length > 0 && (
        <button
          type="button"
          className="card unmarked"
          onClick={() => document.getElementById(`appt-${unmarked[0].id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
        >
          <strong>
            {unmarked.length === 1 ? '1 cita sin marcar' : `${unmarked.length} citas sin marcar`}
          </strong>
          <span className="muted small">Marca si vinieron o no para que cuadren las cuentas →</span>
        </button>
      )}

      {risky.length > 0 && (
        <section className="card risky" aria-label="Clientes que faltan">
          <strong>{risky.length === 1 ? 'Ojo con esta cita' : `Ojo con estas ${risky.length} citas`}</strong>
          <ul>
            {risky.map(({ a, noShows, deposit }) => (
              <li key={a.id}>
                <button
                  type="button"
                  className="risky-btn"
                  onClick={() => document.getElementById(`appt-${a.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                >
                  <span>
                    {formatTime(a.start_time)} · {firstName(a.client_name)}
                    {noShows >= MANY_NO_SHOWS ? ` ya faltó ${timesText(noShows)}` : ''}
                    {deposit && <span className="badge badge-deposit">Pedir depósito</span>}
                  </span>
                  <span aria-hidden="true">→</span>
                </button>
              </li>
            ))}
          </ul>
          <span className="muted small">
            {risky.length > 1
              ? 'Escríbeles para confirmar que vienen o pedirles depósito.'
              : risky[0].deposit
                ? 'Escríbele para pedirle el depósito.'
                : 'Escríbele para confirmar que viene. Desde su ficha puedes pedirle depósito.'}
          </span>
        </section>
      )}

      {fullBlock ? (
        <div className="card blocked-day">
          <div>
            <strong>Día bloqueado</strong>
            {fullBlock.reason && <span className="muted"> · {fullBlock.reason}</span>}
            <div className="muted small">Nadie puede reservar este día desde la página.</div>
          </div>
          <button type="button" className="btn btn-outline" onClick={() => run(() => api.removeBlock(fullBlock.id))}>
            Quitar bloqueo
          </button>
        </div>
      ) : (
        !hours && <p className="card focus-empty muted">Cerrado según el horario. Si hace falta, puedes agregar una cita a mano.</p>
      )}

      {/* Día hora por hora */}
      {rows.length > 0 && (
        <div className="timeline">
          {rows.map((r) => (
            <div key={r.t} className={`slot ${r.current ? 'slot-now' : ''} ${r.past && !r.here.length ? 'slot-past' : ''}`}>
              <div className="slot-time">
                {formatTime(fromMinutes(r.t))}
                {r.current && <span className="now-tag">ahora</span>}
              </div>
              <div className="slot-body">
                {r.here.map((a) => (
                  <ApptCard key={a.id} a={a} now={now} onStatus={(s) => changeStatus(a, s)} onMove={() => startMove(a)} />
                ))}
                {!r.here.length && r.covered && <div className="slot-free muted small">Sigue la cita anterior</div>}
                {!r.here.length && !r.covered && r.block && (
                  <div className="slot-free slot-blocked">
                    <span>Bloqueado{r.block.reason ? ` · ${r.block.reason}` : ''}</span>
                    <button type="button" className="btn btn-sm btn-outline" onClick={() => run(() => api.removeBlock(r.block.id))}>
                      Desbloquear
                    </button>
                  </div>
                )}
                {!r.here.length && !r.covered && !r.block && (
                  <div className="slot-free">
                    <span className="muted">{fullBlock ? 'Bloqueado' : r.past ? 'Pasó sin cita' : 'Libre'}</span>
                    <span className="row slot-actions">
                      {!r.past && !fullBlock && (
                        <button
                          type="button"
                          className="link-btn muted"
                          onClick={() =>
                            run(() =>
                              api.addBlock({
                                day,
                                start_time: fromMinutes(r.t),
                                end_time: fromMinutes(r.t + getSettings().booking.slotMinutes),
                                reason: '',
                              }),
                            )
                          }
                        >
                          Bloquear
                        </button>
                      )}
                      <button type="button" className="btn btn-sm btn-outline" onClick={() => setAdding(fromMinutes(r.t))}>
                        + Cita
                      </button>
                    </span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="row">
        <button type="button" className="btn btn-outline" onClick={() => setAdding(hours?.open ?? '10:00')}>
          + Agregar cita a mano
        </button>
        {!fullBlock && (
          <button type="button" className="btn btn-outline" onClick={() => setBlockingDay(true)}>
            Bloquear todo el día
          </button>
        )}
      </div>

      {cancelled.length > 0 && (
        <div className="stack-8">
          <button type="button" className="link-btn muted" onClick={() => setShowCancelled(!showCancelled)}>
            {showCancelled ? 'Ocultar' : 'Ver'} canceladas ({cancelled.length})
          </button>
          {showCancelled && cancelled.map((a) => <ApptCard key={a.id} a={a} now={now} onStatus={(s) => changeStatus(a, s)} />)}
        </div>
      )}

      {adding && (
        <ManualDialog
          day={day}
          time={adding}
          onClose={() => setAdding(null)}
          onSave={async (input) => {
            await api.addManualAppointment(input)
            setAdding(null)
            if (input.day !== day) setDay(input.day)
            load()
            book.reload()
            notify({ text: `Cita de ${firstName(input.client_name)} guardada` })
          }}
        />
      )}

      {moveDialog}

      {blockingDay && (
        <BlockDayDialog
          day={day}
          onClose={() => setBlockingDay(false)}
          onSave={async (reason) => {
            await api.addBlock({ day, reason })
            setBlockingDay(false)
            load()
          }}
        />
      )}
    </div>
  )
}

/* ------------------------------ Tarjeta de cita ------------------------------ */

function ApptCard({ a, now, onStatus, onMove, showDay = false, big = false }) {
  const [more, setMore] = useState(false)
  const book = useBook()
  const client = book.byPhone.get(a.client_phone)
  const isNew = book.loaded && a.status !== 'cancelada' && isFirstVisit(a, client)
  const noShows = client?.noShows ?? 0
  const flag = book.cards.get(a.client_phone)?.flag ?? 'ninguno'
  const pendingSt = a.status === 'confirmada'
  const deposit = pendingSt && flag === 'pedir_deposito'
  const started = hasStarted(a, now)
  const live = pendingSt && a.day === now.date && started && toMinutes(a.end_time) > now.minutes
  const overdue = pendingSt && started && !live
  const pill = live
    ? { label: 'En la silla', cls: 'st-live' }
    : overdue
      ? { label: 'Falta marcar', cls: 'st-no' }
      : STATUS[a.status]

  return (
    <article id={big ? undefined : `appt-${a.id}`} className={`card appt ${STATUS[a.status].cls} ${big ? 'appt-big' : ''} ${overdue ? 'appt-overdue' : ''}`}>
      <div className="appt-top">
        <div className="appt-info">
          <button type="button" className="appt-name appt-name-btn" onClick={() => book.open(a.client_phone)} aria-label={`Ficha de ${a.client_name}`}>
            {a.client_name}
          </button>
          {(isNew || noShows > 0 || deposit || flag === 'no_reservar') && (
            <div className="badges">
              {deposit && <span className="badge badge-deposit">Pedir depósito</span>}
              {isNew && <span className="badge badge-new">Cliente nuevo</span>}
              {noShows > 0 && <span className="badge badge-warn">Faltó {timesText(noShows)}</span>}
              {flag === 'no_reservar' && <span className="badge badge-muted">Solo por WhatsApp</span>}
            </div>
          )}
          <div className="appt-meta">
            {showDay && `${formatDate(a.day)} · `}
            {formatTime(a.start_time)} · {a.service} · <span className="appt-price">{money(a.price)}</span>
          </div>
        </div>
        <span className={`pill ${pill.cls}`}>{pill.label}</span>
      </div>

      {client?.notes && (
        <p className="appt-client-note">
          <span className="muted">Ficha:</span> {client.notes}
        </p>
      )}
      {a.notes && <p className="appt-notes">“{a.notes}”</p>}

      <div className="appt-actions">
        {pendingSt && started && (
          <>
            <button type="button" className="btn btn-accent btn-grow" onClick={() => onStatus('completada')}>
              ✓ Terminó
            </button>
            <button type="button" className="btn btn-outline" onClick={() => onStatus('no_asistio')}>
              No vino
            </button>
          </>
        )}
        {pendingSt && !started && (
          <>
            <a className="btn btn-outline btn-grow" href={waLink(a.client_phone, reminderText(a))} target="_blank" rel="noopener noreferrer">
              Recordar por WhatsApp
            </a>
            {onMove && (
              <button type="button" className="btn btn-outline" onClick={onMove}>
                Mover
              </button>
            )}
          </>
        )}
        {!pendingSt && (
          <button type="button" className="btn btn-sm btn-outline btn-grow" onClick={() => onStatus('confirmada')}>
            Regresar a pendiente
          </button>
        )}
        <button
          type="button"
          className="btn btn-outline btn-more"
          aria-expanded={more}
          aria-label={more ? 'Menos opciones' : 'Más opciones'}
          onClick={() => setMore(!more)}
        >
          {more ? '×' : '•••'}
        </button>
      </div>

      {more && (
        <div className="appt-more">
          <a className="btn btn-sm btn-outline" href={waLink(a.client_phone, reminderText(a))} target="_blank" rel="noopener noreferrer">
            WhatsApp
          </a>
          <a className="btn btn-sm btn-outline" href={`tel:+${a.client_phone}`}>
            Llamar · {prettyPhone(a.client_phone)}
          </a>
          <button type="button" className="btn btn-sm btn-outline" onClick={() => book.open(a.client_phone)}>
            Ficha del cliente
          </button>
          {pendingSt && started && onMove && (
            <button type="button" className="btn btn-sm btn-outline" onClick={onMove}>
              Mover
            </button>
          )}
          {pendingSt && (
            <button type="button" className="btn btn-sm btn-outline btn-danger" onClick={() => onStatus('cancelada')}>
              Cancelar cita
            </button>
          )}
          <span className="muted small">
            Código #{a.code}
            {a.source === 'manual' && ' · agregada a mano'}
          </span>
        </div>
      )}
    </article>
  )
}

/* ------------------------------ Diálogos ------------------------------ */

function useDialog() {
  const ref = useRef(null)
  useEffect(() => {
    ref.current.showModal()
  }, [])
  return ref
}

/** client: { name, phone } para llenar los datos (desde la ficha). */
function ManualDialog({ day, time, client, onClose, onSave }) {
  const { services } = useSettings()
  const ref = useDialog()
  const book = useBook()
  const [f, setF] = useState(() => {
    const p = client?.phone ?? ''
    const cc = p.length > 10 ? p.slice(0, -10) : '52'
    return {
      service: services[0].name,
      day,
      start_time: time,
      client_name: client?.name ?? '',
      country: ['52', '1'].includes(cc) ? cc : '52',
      phone: p ? p.slice(-10) : '',
      notes: '',
    }
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const autoName = useRef('') // el último nombre que se llenó solo

  const digitsOnly = f.phone.replace(/\D/g, '')
  const known = digitsOnly.length >= 10 ? book.byPhone.get(f.country + digitsOnly) ?? book.byPhone.get(digitsOnly) : null

  /** Al escribir un teléfono que ya existe, llena el nombre (sin borrar uno que escribiste tú). */
  function changePhone(next) {
    const d = next.phone.replace(/\D/g, '')
    const c = d.length >= 10 ? book.byPhone.get(next.country + d) ?? book.byPhone.get(d) : null
    if (c && (!next.client_name.trim() || next.client_name === autoName.current)) {
      autoName.current = c.name
      next = { ...next, client_name: c.name }
    } else if (!c && autoName.current && next.client_name === autoName.current) {
      autoName.current = ''
      next = { ...next, client_name: '' }
    }
    setF(next)
  }

  async function submit(e) {
    e.preventDefault()
    const svc = services.find((s) => s.name === f.service)
    const phone = f.phone.replace(/\D/g, '')
    if (phone.length < 8) return setError('Escribe un teléfono válido.')
    setBusy(true)
    setError('')
    try {
      await onSave({
        service: svc.name,
        price: svc.price,
        minutes: svc.minutes,
        day: f.day,
        start_time: f.start_time,
        client_name: f.client_name.trim(),
        client_phone: f.country + phone,
        notes: f.notes.trim(),
      })
    } catch (e2) {
      setError(e2.message)
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} className="card manual" onClose={onClose}>
      <form className="stack-16" onSubmit={submit}>
        <h2 className="h3-plain">Agregar cita</h2>
        <fieldset className="field svc-pick">
          <legend>Servicio</legend>
          <div className="row">
            {services.map((s) => (
              <button
                key={s.name}
                type="button"
                className={`chip ${f.service === s.name ? 'chip-on' : ''}`}
                aria-pressed={f.service === s.name}
                onClick={() => setF({ ...f, service: s.name })}
              >
                {s.name} · {money(s.price)}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="fields fields-2">
          <label className="field">
            <span>Día</span>
            <input type="date" required value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} />
          </label>
          <label className="field">
            <span>Hora</span>
            <input type="time" required step={300} value={f.start_time} onChange={(e) => setF({ ...f, start_time: e.target.value })} />
          </label>
        </div>
        <label className="field">
          <span>Teléfono</span>
          <span className="phone">
            <select aria-label="País" value={f.country} onChange={(e) => changePhone({ ...f, country: e.target.value })}>
              <option value="52">MX +52</option>
              <option value="1">US +1</option>
            </select>
            <input required type="tel" inputMode="numeric" value={f.phone} onChange={(e) => changePhone({ ...f, phone: e.target.value })} />
          </span>
          {known && (
            <span className="known-client">
              Ya es cliente · {known.visits} {known.visits === 1 ? 'visita' : 'visitas'}
              {known.noShows > 0 && <span className="warn"> · faltó {known.noShows}</span>}
              {known.flag !== 'ninguno' && <span className="warn"> · {FLAGS[known.flag].label.toLowerCase()}</span>}
              {known.notes && <span className="muted"> · {known.notes}</span>}
            </span>
          )}
        </label>
        <label className="field">
          <span>Nombre del cliente</span>
          <input required minLength={2} autoComplete="off" value={f.client_name} onChange={(e) => setF({ ...f, client_name: e.target.value })} />
        </label>
        <label className="field">
          <span>Notas (opcional)</span>
          <input value={f.notes} maxLength={300} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="row end">
          <button type="button" className="btn btn-outline" onClick={() => ref.current.close()}>
            Cerrar
          </button>
          <button className="btn btn-accent" disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar cita'}
          </button>
        </div>
      </form>
    </dialog>
  )
}

/** Mover una cita: tocar un día y luego una hora libre (donde cabe su duración). */
function MoveDialog({ a, onClose, onSave }) {
  const ref = useDialog()
  const days = useDays(45)
  const { slotsByDay, loading, error: loadError, refresh } = useSlots(days, a.minutes, a)
  const [day, setDay] = useState(days.includes(a.day) ? a.day : days[0])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const current = day === a.day ? a.start_time : null

  async function pick(t) {
    if (t === current) return ref.current.close()
    setBusy(true)
    setError('')
    try {
      await onSave(day, t)
    } catch (e) {
      setError(e.message)
      setBusy(false)
      refresh()
    }
  }

  return (
    <dialog ref={ref} className="card manual" onClose={onClose}>
      <div className="stack-16">
        <div className="stack-4">
          <h2 className="h3-plain">Mover cita de {firstName(a.client_name)}</h2>
          <p className="muted small">
            Ahora: {formatDate(a.day)} a las {formatTime(a.start_time)} · {a.service} ({a.minutes} min). Toca el día y la nueva hora.
          </p>
        </div>
        <DayPicker days={days} slotsByDay={slotsByDay} loading={loading} value={day} onChange={setDay} />
        {loading ? (
          <p className="muted">Cargando horas…</p>
        ) : (
          <TimePicker
            slots={slotsByDay[day]}
            value={current}
            onChange={pick}
            disabled={busy}
            empty="No hay horas libres este día. Prueba otro."
          />
        )}
        {(error || loadError) && (
          <p className="error" role="alert">
            {error || loadError}
          </p>
        )}
        <div className="row end">
          <button type="button" className="btn btn-outline" onClick={() => ref.current.close()}>
            Cerrar
          </button>
        </div>
      </div>
    </dialog>
  )
}

const BLOCK_REASONS = ['Día libre', 'Vacaciones', 'Enfermo', 'Evento']

function BlockDayDialog({ day, onClose, onSave }) {
  const ref = useDialog()
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      await onSave(reason.trim())
    } catch (e2) {
      setError(e2.message)
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} className="card manual" onClose={onClose}>
      <form className="stack-16" onSubmit={submit}>
        <h2 className="h3-plain">Bloquear {formatDate(day)}</h2>
        <p className="muted small">Nadie podrá reservar este día desde la página. Las citas que ya tienes no se borran.</p>
        <div className="row">
          {BLOCK_REASONS.map((r) => (
            <button key={r} type="button" className={`chip ${reason === r ? 'chip-on' : ''}`} onClick={() => setReason(r)}>
              {r}
            </button>
          ))}
        </div>
        <label className="field">
          <span>Motivo (opcional)</span>
          <input value={reason} maxLength={120} onChange={(e) => setReason(e.target.value)} />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="row end">
          <button type="button" className="btn btn-outline" onClick={() => ref.current.close()}>
            Cerrar
          </button>
          <button className="btn btn-accent" disabled={busy}>
            {busy ? 'Guardando…' : 'Bloquear día'}
          </button>
        </div>
      </form>
    </dialog>
  )
}

/* ------------------------------ Próximas citas ------------------------------ */

function Upcoming({ notify, openDay }) {
  const book = useBook()
  const now = useNow()
  const today = now.date
  const [appts, setAppts] = useState(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const rows = await api.listAppointments(today, addDays(today, 60))
      setAppts(rows.filter((a) => a.status === 'confirmada'))
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [today])

  useAutoReload(load)
  const [startMove, moveDialog] = useMove(load, notify)

  async function changeStatus(a, status) {
    try {
      await api.setStatus(a.id, status)
      await load()
      book.reload()
      notify({
        text: `${firstName(a.client_name)}: ${DONE_TEXT[status]}`,
        undo: async () => {
          await api.setStatus(a.id, 'confirmada')
          await load()
          book.reload()
        },
      })
    } catch (e) {
      setError(e.message)
    }
  }

  if (error && !appts) return <p className="error">{error}</p>
  if (!appts) return <p className="muted">Cargando…</p>

  const byDay = group(appts)
  const total = appts.reduce((s, a) => s + a.price, 0)

  return (
    <div className="stack-24">
      <div className="section-head">
        <h1 className="display h2">Próximas</h1>
        <p className="muted">{appts.length ? `${appts.length} citas · ${money(total)} esperado` : 'Próximos 60 días'}</p>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!appts.length && <p className="card focus-empty muted">No hay citas pendientes en los próximos 60 días.</p>}
      {Object.entries(byDay).map(([d, list]) => (
        <section key={d} className="stack-8">
          <div className="day-head">
            <h2 className="day-title">
              {d === today ? 'Hoy' : d === addDays(today, 1) ? 'Mañana' : formatDate(d)}{' '}
              <span className="muted small">
                · {list.length} {list.length === 1 ? 'cita' : 'citas'}
              </span>
            </h2>
            <button type="button" className="link-btn" onClick={() => openDay(d)}>
              Ver día →
            </button>
          </div>
          {list.map((a) => (
            <ApptCard key={a.id} a={a} now={now} onStatus={(s) => changeStatus(a, s)} onMove={() => startMove(a)} />
          ))}
        </section>
      ))}
      {moveDialog}
    </div>
  )
}

function group(list) {
  const out = {}
  for (const a of list) (out[a.day] ??= []).push(a)
  return out
}

/* ------------------------------ Clientes ------------------------------ */

function Clients() {
  const book = useBook()
  const [query, setQuery] = useState('')
  const { reload } = book

  // Al abrir la pestaña se recarga, para incluir reservas que llegaron desde la página.
  useEffect(() => {
    reload()
  }, [reload])

  const clients = useMemo(
    () => [...book.byPhone.values()].sort((x, y) => y.visits - x.visits || x.name.localeCompare(y.name)),
    [book.byPhone],
  )

  if (book.error && !book.loaded) return <p className="error">{book.error}</p>
  if (!book.loaded) return <p className="muted">Cargando…</p>

  const q = query.trim().toLowerCase()
  const shown = q ? clients.filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q.replace(/\D/g, '') || '¬')) : clients

  return (
    <div className="stack-24">
      <div className="section-head">
        <h1 className="display h2">Clientes</h1>
        <input
          className="search"
          type="search"
          placeholder="Buscar por nombre o teléfono"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {!shown.length ? (
        <p className="muted">{clients.length ? 'Nadie coincide con la búsqueda.' : 'Todavía no hay clientes.'}</p>
      ) : (
        <>
          <p className="muted small">Toca un cliente para ver su ficha y dejarle notas.</p>
          <div className="table-wrap">
            <table className="table table-clients">
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Visitas</th>
                  <th>Gastado</th>
                  <th>Última visita</th>
                  <th>Próxima cita</th>
                  <th>Faltas</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.phone} className="row-link" onClick={() => book.open(c.phone)}>
                    <td>
                      <button type="button" className="client-btn" onClick={(e) => (e.stopPropagation(), book.open(c.phone))}>
                        <strong>{c.name}</strong>
                        <span className="muted small">{prettyPhone(c.phone)}</span>
                        {c.flag !== 'ninguno' && (
                          <span className={`badge ${c.flag === 'pedir_deposito' ? 'badge-deposit' : 'badge-muted'}`}>
                            {c.flag === 'pedir_deposito' ? 'Pedir depósito' : 'Solo por WhatsApp'}
                          </span>
                        )}
                        {c.notes && <span className="client-note small">{c.notes}</span>}
                      </button>
                    </td>
                    <td>{c.visits}</td>
                    <td>{money(c.spent)}</td>
                    <td>{c.last ? formatDate(c.last) : '—'}</td>
                    <td>{c.next ? `${formatDate(c.next.day)} ${formatTime(c.next.start_time)}` : '—'}</td>
                    <td className={c.noShows ? 'warn' : ''}>{c.noShows}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}

/* ------------------------------ Ficha del cliente ------------------------------ */

function ClientSheet({ phone, onClose, onNewAppt, notify }) {
  const ref = useDialog()
  const book = useBook()
  const summary = book.byPhone.get(phone)
  const card = book.cards.get(phone)
  const [appts, setAppts] = useState(null)
  const [saved, setSaved] = useState(card?.notes ?? '')
  const [notes, setNotes] = useState(card?.notes ?? '')
  const [flag, setFlag] = useState(card?.flag ?? 'ninguno')
  const [savingFlag, setSavingFlag] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .listClientAppointments(phone)
      .then(setAppts)
      .catch((e) => setError(e.message))
  }, [phone])

  const name = appts?.[0]?.client_name ?? summary?.name ?? prettyPhone(phone)
  const dirty = notes.trim() !== saved.trim()
  const done = appts?.filter((a) => a.status === 'completada') ?? []
  const noShows = appts?.filter((a) => a.status === 'no_asistio').length ?? 0
  const spent = done.reduce((s, a) => s + a.price, 0)
  const today = nowLocal().date
  const upcoming = appts?.filter((a) => a.status === 'confirmada' && a.day >= today) ?? []

  async function save() {
    setSaving(true)
    setError('')
    try {
      await api.saveClient(phone, { notes: notes.trim() || null })
      setSaved(notes.trim())
      setNotes(notes.trim())
      book.reload()
      notify({ text: `Nota de ${firstName(name)} guardada` })
    } catch (e) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  async function changeFlag(next) {
    if (next === flag || savingFlag) return
    const prev = flag
    setFlag(next)
    setSavingFlag(true)
    setError('')
    try {
      await api.saveClient(phone, { flag: next })
      book.reload()
      notify({ text: `${firstName(name)}: ${FLAGS[next].label.toLowerCase()}` })
    } catch (e) {
      setFlag(prev)
      setError(e.message)
    } finally {
      setSavingFlag(false)
    }
  }

  /** No cerrar sin querer si la nota no se ha guardado. */
  const okToLeave = () => !dirty || window.confirm('La nota tiene cambios sin guardar. ¿Salir de todos modos?')

  return (
    <dialog
      ref={ref}
      className="card manual sheet"
      aria-label={`Ficha de ${name}`}
      onClose={onClose}
      onCancel={(e) => !okToLeave() && e.preventDefault()}
    >
      <div className="stack-16">
        <div className="sheet-head">
          <div className="stack-4">
            <h2 className="h3-plain">{name}</h2>
            <span className="muted">{prettyPhone(phone)}</span>
          </div>
          <button type="button" className="btn btn-outline btn-more" aria-label="Cerrar ficha" onClick={() => okToLeave() && ref.current.close()}>
            ×
          </button>
        </div>

        <div className="row">
          <a className="btn btn-sm btn-outline" href={waLink(phone)} target="_blank" rel="noopener noreferrer">
            WhatsApp
          </a>
          <a className="btn btn-sm btn-outline" href={`tel:+${phone}`}>
            Llamar
          </a>
          <button
            type="button"
            className="btn btn-sm btn-accent"
            onClick={() => okToLeave() && onNewAppt({ name, phone })}
          >
            + Nueva cita para este cliente
          </button>
        </div>

        <div className="card summary">
          <div>
            <strong>{appts ? done.length : '–'}</strong>
            <span>visitas</span>
          </div>
          <div>
            <strong className="ok">{appts ? money(spent) : '–'}</strong>
            <span>gastado</span>
          </div>
          <div>
            <strong className={noShows ? 'warn' : ''}>{appts ? noShows : '–'}</strong>
            <span>faltas</span>
          </div>
        </div>

        {appts && noShows >= MANY_NO_SHOWS && flag === 'ninguno' && (
          <div className="card risky" role="note">
            <strong>
              {firstName(name)} ya faltó {timesText(noShows)}
            </strong>
            <span className="muted small">Te sugerimos pedirle depósito antes de su próxima cita.</span>
            <button type="button" className="btn btn-sm btn-outline" disabled={savingFlag} onClick={() => changeFlag('pedir_deposito')}>
              Pedirle depósito
            </button>
          </div>
        )}

        <fieldset className="field flag-field" disabled={savingFlag}>
          <legend>Reservas en línea</legend>
          <div className="flag-options" role="radiogroup" aria-label="Reservas en línea">
            {Object.entries(FLAGS).map(([id, f]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={flag === id}
                className={`chip ${flag === id ? 'chip-on' : ''}`}
                onClick={() => changeFlag(id)}
              >
                {f.label}
              </button>
            ))}
          </div>
          <span className="muted small">{FLAGS[flag].help}</span>
        </fieldset>

        <label className="field">
          <span>Notas del cliente</span>
          <textarea
            className="notes-input"
            rows={3}
            maxLength={1000}
            placeholder="Ej.: fade #1, raya izquierda, no le gusta muy corto arriba"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <span className="muted small">Se ven en cada cita de este cliente en la agenda.</span>
        </label>
        <div className="row end">
          {dirty && <span className="muted small unsaved">Sin guardar</span>}
          <button type="button" className="btn btn-accent" disabled={!dirty || saving} onClick={save}>
            {saving ? 'Guardando…' : 'Guardar nota'}
          </button>
        </div>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        <section className="stack-8">
          <h3 className="sheet-sub">
            Historial {appts && <span className="muted small">· {appts.length} {appts.length === 1 ? 'cita' : 'citas'}</span>}
          </h3>
          {!appts ? (
            <p className="muted small">Cargando…</p>
          ) : (
            <ul className="history">
              {appts.map((a) => (
                <li key={a.id} className={a.day >= today && a.status === 'confirmada' ? 'history-next' : ''}>
                  <div className="stack-4">
                    <strong>
                      {formatDate(a.day)} · {formatTime(a.start_time)}
                    </strong>
                    <span className="muted small">
                      {a.service} · {money(a.price)}
                      {a.notes && ` · “${a.notes}”`}
                    </span>
                  </div>
                  <span className={`pill ${STATUS[a.status].cls}`}>
                    {upcoming.includes(a) ? 'Próxima' : STATUS[a.status].label}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </dialog>
  )
}

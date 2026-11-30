import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { booking, services, shop } from '../data/elcutz.js'
import * as api from '../lib/api.js'
import {
  addDays,
  formatDate,
  formatTime,
  fromMinutes,
  hoursFor,
  nowLocal,
  prettyPhone,
  toMinutes,
  waLink,
} from '../lib/time.js'

const STATUS = {
  confirmada: { label: 'Confirmada', cls: 'st-confirmada' },
  completada: { label: 'Completada', cls: 'st-completada' },
  no_asistio: { label: 'No asistió', cls: 'st-no' },
  cancelada: { label: 'Cancelada', cls: 'st-cancelada' },
}
const ACTIVE = ['confirmada', 'completada']
const money = (n) => `$${n.toLocaleString('es-MX')}`

const reminderText = (a) =>
  `Hola ${a.client_name.split(' ')[0]}, te recordamos tu cita en ${shop.name}: ${a.service}, ${formatDate(a.day)} a las ${formatTime(a.start_time)}. ${shop.address}. ¡Te esperamos!`

export default function Admin() {
  const [session, setSession] = useState(undefined)
  const [err, setErr] = useState('')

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

function Panel({ session, onLogout }) {
  const [tab, setTab] = useState('agenda')
  return (
    <div className="admin">
      <header className="site-header">
        <div className="container header-row">
          <span className="wordmark" style={{ fontSize: 32 }}>
            el<span className="accent">cutz</span> <span className="admin-tag">panel</span>
          </span>
          <nav className="tabs" aria-label="Secciones del panel">
            {[
              ['agenda', 'Agenda'],
              ['proximas', 'Próximas'],
              ['clientes', 'Clientes'],
            ].map(([id, label]) => (
              <button key={id} type="button" className={`tab ${tab === id ? 'tab-on' : ''}`} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </nav>
          <div className="row">
            <a className="btn btn-outline" href="#inicio">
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
        {tab === 'agenda' && <Agenda />}
        {tab === 'proximas' && <Upcoming />}
        {tab === 'clientes' && <Clients />}
      </main>
    </div>
  )
}

/* ------------------------------ Agenda del día ------------------------------ */

function Agenda() {
  const today = nowLocal().date
  const [day, setDay] = useState(today)
  const [appts, setAppts] = useState([])
  const [blocks, setBlocks] = useState([])
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(null) // hora para una cita manual
  const [showCancelled, setShowCancelled] = useState(false)

  const load = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([api.listAppointments(day, day), api.listBlocks(day, day)])
      setAppts(a)
      setBlocks(b)
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [day])

  useEffect(() => {
    load()
    const id = setInterval(load, 60_000)
    return () => clearInterval(id)
  }, [load])

  async function run(fn) {
    try {
      await fn()
      await load()
    } catch (e) {
      setError(e.message)
    }
  }

  const hours = hoursFor(day)
  const active = appts.filter((a) => ACTIVE.includes(a.status) || a.status === 'no_asistio')
  const cancelled = appts.filter((a) => a.status === 'cancelada')
  const fullBlock = blocks.find((b) => !b.start_time)
  const partialBlocks = blocks.filter((b) => b.start_time)

  // Filas: cada hora del horario + citas fuera de horario.
  const rows = useMemo(() => {
    const out = []
    const used = new Set()
    if (hours) {
      for (let t = toMinutes(hours.open); t < toMinutes(hours.close); t += booking.slotMinutes) {
        const end = t + booking.slotMinutes
        const here = active.filter((a) => toMinutes(a.start_time) >= t && toMinutes(a.start_time) < end)
        here.forEach((a) => used.add(a.id))
        const covered = active.some((a) => toMinutes(a.start_time) < t && toMinutes(a.end_time) > t)
        const block = partialBlocks.find((b) => toMinutes(b.start_time) < end && toMinutes(b.end_time) > t)
        out.push({ t, here, covered, block })
      }
    }
    active
      .filter((a) => !used.has(a.id))
      .forEach((a) => out.push({ t: toMinutes(a.start_time), here: [a], covered: false, block: null }))
    return out.sort((x, y) => x.t - y.t)
  }, [hours, active, partialBlocks])

  const done = appts.filter((a) => a.status === 'completada')
  const pending = appts.filter((a) => a.status === 'confirmada')
  const noShow = appts.filter((a) => a.status === 'no_asistio')
  const now = nowLocal()

  return (
    <div className="stack-24">
      <div className="agenda-nav">
        <div className="row">
          <button type="button" className="btn btn-outline" aria-label="Día anterior" onClick={() => setDay(addDays(day, -1))}>
            ‹
          </button>
          <button type="button" className="btn btn-outline" onClick={() => setDay(today)} disabled={day === today}>
            Hoy
          </button>
          <button type="button" className="btn btn-outline" aria-label="Día siguiente" onClick={() => setDay(addDays(day, 1))}>
            ›
          </button>
          <input
            type="date"
            className="date-input"
            aria-label="Elegir fecha"
            value={day}
            onChange={(e) => e.target.value && setDay(e.target.value)}
          />
        </div>
        <h1 className="display h2">{day === today ? 'Hoy' : formatDate(day)}</h1>
      </div>

      <div className="stats">
        <Stat label="Citas" value={pending.length + done.length + noShow.length} />
        <Stat label="Pendientes" value={pending.length} />
        <Stat label="Cobrado" value={money(done.reduce((s, a) => s + a.price, 0))} />
        <Stat label="Por cobrar" value={money(pending.reduce((s, a) => s + a.price, 0))} />
        <Stat label="No asistieron" value={noShow.length} />
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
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
        !hours && <p className="muted">Este día está cerrado según el horario. Puedes agregar una cita a mano si hace falta.</p>
      )}

      <div className="timeline">
        {rows.map((r) => (
          <div key={r.t} className="slot">
            <div className="slot-time">{formatTime(fromMinutes(r.t))}</div>
            <div className="slot-body">
              {r.here.map((a) => (
                <ApptCard key={a.id} a={a} onStatus={(s) => run(() => api.setStatus(a.id, s))} />
              ))}
              {!r.here.length && r.covered && <div className="slot-free muted small">Ocupado por la cita anterior</div>}
              {!r.here.length && !r.covered && r.block && (
                <div className="slot-free slot-blocked">
                  <span>
                    Bloqueado{r.block.reason ? ` · ${r.block.reason}` : ''}
                  </span>
                  <button type="button" className="link-btn" onClick={() => run(() => api.removeBlock(r.block.id))}>
                    Desbloquear
                  </button>
                </div>
              )}
              {!r.here.length && !r.covered && !r.block && (
                <div className="slot-free">
                  <span className="muted">{fullBlock ? 'Bloqueado' : day === now.date && r.t < now.minutes ? '—' : 'Libre'}</span>
                  <span className="row">
                    <button type="button" className="link-btn" onClick={() => setAdding(fromMinutes(r.t))}>
                      + Cita
                    </button>
                    {!fullBlock && (
                      <button
                        type="button"
                        className="link-btn muted"
                        onClick={() =>
                          run(() =>
                            api.addBlock({
                              day,
                              start_time: fromMinutes(r.t),
                              end_time: fromMinutes(r.t + booking.slotMinutes),
                              reason: '',
                            }),
                          )
                        }
                      >
                        Bloquear
                      </button>
                    )}
                  </span>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="row">
        <button type="button" className="btn btn-outline" onClick={() => setAdding(hours?.open ?? '10:00')}>
          + Agregar cita a mano
        </button>
        {!fullBlock && (
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              const reason = prompt('Motivo (opcional), p. ej. "Día libre"', '')
              if (reason !== null) run(() => api.addBlock({ day, reason }))
            }}
          >
            Bloquear todo el día
          </button>
        )}
      </div>

      {cancelled.length > 0 && (
        <div className="stack-8">
          <button type="button" className="link-btn muted" onClick={() => setShowCancelled(!showCancelled)}>
            {showCancelled ? 'Ocultar' : 'Ver'} canceladas ({cancelled.length})
          </button>
          {showCancelled &&
            cancelled.map((a) => <ApptCard key={a.id} a={a} onStatus={(s) => run(() => api.setStatus(a.id, s))} />)}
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
            load()
          }}
        />
      )}
    </div>
  )
}

function Stat({ label, value }) {
  return (
    <div className="card stat">
      <span className="muted small">{label}</span>
      <strong>{value}</strong>
    </div>
  )
}

function ApptCard({ a, onStatus, showDay = false }) {
  const st = STATUS[a.status]
  return (
    <article className={`card appt ${st.cls}`}>
      <div className="appt-top">
        <div>
          <strong className="appt-name">{a.client_name}</strong>
          <div className="muted small">
            {showDay && `${formatDate(a.day)} · `}
            {formatTime(a.start_time)} – {formatTime(a.end_time)} · {a.service} · {money(a.price)}
            {a.source === 'manual' && ' · agregada a mano'}
          </div>
        </div>
        <span className={`pill ${st.cls}`}>{st.label}</span>
      </div>
      {a.notes && <p className="appt-notes">“{a.notes}”</p>}
      <div className="appt-actions">
        <span className="row">
          <a className="link-btn" href={waLink(a.client_phone, reminderText(a))} target="_blank" rel="noopener noreferrer">
            WhatsApp
          </a>
          <a className="link-btn" href={`tel:+${a.client_phone}`}>
            {prettyPhone(a.client_phone)}
          </a>
          <span className="muted small">#{a.code}</span>
        </span>
        <span className="row">
          {a.status === 'confirmada' ? (
            <>
              <button type="button" className="btn btn-sm btn-accent" onClick={() => onStatus('completada')}>
                Completada
              </button>
              <button type="button" className="btn btn-sm btn-outline" onClick={() => onStatus('no_asistio')}>
                No asistió
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline btn-danger"
                onClick={() => confirm(`¿Cancelar la cita de ${a.client_name}?`) && onStatus('cancelada')}
              >
                Cancelar
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-sm btn-outline" onClick={() => onStatus('confirmada')}>
              Regresar a confirmada
            </button>
          )}
        </span>
      </div>
    </article>
  )
}

function ManualDialog({ day, time, onClose, onSave }) {
  const ref = useRef(null)
  const [f, setF] = useState({
    service: services[0].name,
    day,
    start_time: time,
    client_name: '',
    country: '52',
    phone: '',
    notes: '',
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    ref.current.showModal()
  }, [])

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
        <label className="field">
          <span>Servicio</span>
          <select value={f.service} onChange={(e) => setF({ ...f, service: e.target.value })}>
            {services.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name} · ${s.price}
              </option>
            ))}
          </select>
        </label>
        <div className="fields">
          <label className="field">
            <span>Día</span>
            <input type="date" required value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} />
          </label>
          <label className="field">
            <span>Hora</span>
            <input
              type="time"
              required
              step={300}
              value={f.start_time}
              onChange={(e) => setF({ ...f, start_time: e.target.value })}
            />
          </label>
        </div>
        <label className="field">
          <span>Nombre del cliente</span>
          <input required minLength={2} value={f.client_name} onChange={(e) => setF({ ...f, client_name: e.target.value })} />
        </label>
        <label className="field">
          <span>Teléfono</span>
          <span className="phone">
            <select aria-label="País" value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })}>
              <option value="52">MX +52</option>
              <option value="1">US +1</option>
            </select>
            <input required type="tel" inputMode="numeric" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
          </span>
        </label>
        <label className="field">
          <span>Notas</span>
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

/* ------------------------------ Próximas citas ------------------------------ */

function Upcoming() {
  const today = nowLocal().date
  const [appts, setAppts] = useState(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const rows = await api.listAppointments(today, addDays(today, 60))
      setAppts(rows.filter((a) => a.status === 'confirmada'))
    } catch (e) {
      setError(e.message)
    }
  }, [today])

  useEffect(() => {
    load()
  }, [load])

  if (error) return <p className="error">{error}</p>
  if (!appts) return <p className="muted">Cargando…</p>
  if (!appts.length) return <p className="muted">No hay citas pendientes en los próximos 60 días.</p>

  const byDay = Object.groupBy ? Object.groupBy(appts, (a) => a.day) : group(appts)
  const total = appts.reduce((s, a) => s + a.price, 0)

  return (
    <div className="stack-24">
      <div className="section-head">
        <h1 className="display h2">Próximas citas</h1>
        <p className="muted">
          {appts.length} citas · {money(total)} esperado
        </p>
      </div>
      {Object.entries(byDay).map(([d, list]) => (
        <section key={d} className="stack-8">
          <h2 className="day-title">
            {d === today ? 'Hoy' : d === addDays(today, 1) ? 'Mañana' : formatDate(d)}{' '}
            <span className="muted small">· {list.length}</span>
          </h2>
          {list.map((a) => (
            <ApptCard
              key={a.id}
              a={a}
              onStatus={async (s) => {
                try {
                  await api.setStatus(a.id, s)
                  load()
                } catch (e) {
                  setError(e.message)
                }
              }}
            />
          ))}
        </section>
      ))}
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
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')

  useEffect(() => {
    api
      .listHistory()
      .then(setRows)
      .catch((e) => setError(e.message))
  }, [])

  const clients = useMemo(() => {
    if (!rows) return []
    const today = nowLocal().date
    const map = new Map()
    for (const a of rows) {
      const c = map.get(a.client_phone) ?? {
        phone: a.client_phone,
        name: a.client_name,
        visits: 0,
        noShows: 0,
        spent: 0,
        last: null,
        next: null,
      }
      c.name = a.client_name
      if (a.status === 'completada') {
        c.visits++
        c.spent += a.price
        if (!c.last || a.day > c.last) c.last = a.day
      }
      if (a.status === 'no_asistio') c.noShows++
      if (a.status === 'confirmada' && a.day >= today && (!c.next || a.day < c.next.day)) c.next = a
      map.set(a.client_phone, c)
    }
    return [...map.values()].sort((x, y) => y.visits - x.visits || x.name.localeCompare(y.name))
  }, [rows])

  if (error) return <p className="error">{error}</p>
  if (!rows) return <p className="muted">Cargando…</p>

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
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Teléfono</th>
                <th>Visitas</th>
                <th>Gastado</th>
                <th>Última visita</th>
                <th>Próxima cita</th>
                <th>Faltas</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.phone}>
                  <td>
                    <strong>{c.name}</strong>
                  </td>
                  <td>
                    <a href={waLink(c.phone)} target="_blank" rel="noopener noreferrer">
                      {prettyPhone(c.phone)}
                    </a>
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
      )}
    </div>
  )
}

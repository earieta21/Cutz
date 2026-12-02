import { useState } from 'react'
import { booking, shop } from '../data/elcutz.js'
import { DEMO, WHATSAPP_ONLY, bookAppointment, cancelAppointment, findAppointment, rescheduleAppointment } from '../lib/api.js'
import { useSettings } from '../lib/settings.js'
import { formatDate, formatTime, toMinutes, waLink } from '../lib/time.js'
import { useDays, useSlots } from '../lib/useSlots.js'
import { DayPicker, TimePicker } from './SlotPicker.jsx'

const COUNTRIES = [
  { code: '52', label: 'MX +52' },
  { code: '1', label: 'US +1' },
]

function calendarLink(appt) {
  const stamp = (d, t) => `${d.replaceAll('-', '')}T${t.replace(':', '')}00`
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${appt.service} · ${shop.name}`,
    dates: `${stamp(appt.day, appt.start_time)}/${stamp(appt.day, appt.end_time)}`,
    ctz: booking.timeZone,
    location: shop.address,
    details: `Código de tu cita: ${appt.code}`,
  })
  return `https://calendar.google.com/calendar/render?${params}`
}

export default function Booking({ service, onService }) {
  const { services, policies, booking: rules, contact } = useSettings()
  const days = useDays(rules.daysAhead)
  const [day, setDay] = useState(null)
  const [time, setTime] = useState(null)
  const [form, setForm] = useState({ name: '', country: '52', phone: '', notes: '' })
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [done, setDone] = useState(null)

  const svc = services.find((s) => s.name === service)
  const { slotsByDay, loading, error: loadError, refresh } = useSlots(days, svc?.minutes)

  // Si cambia el servicio y la hora elegida ya no cabe, deja de contar como elegida.
  const pickedTime = day && slotsByDay[day]?.includes(time) ? time : null

  const phoneDigits = form.phone.replace(/\D/g, '')
  const phoneOk = form.country === '52' || form.country === '1' ? phoneDigits.length === 10 : phoneDigits.length >= 8
  const canSubmit = svc && day && pickedTime && form.name.trim().length >= 2 && phoneOk && !sending

  async function submit(e) {
    e.preventDefault()
    if (!canSubmit) return
    setSending(true)
    setError('')
    try {
      const res = await bookAppointment({
        service: svc.name,
        price: svc.price,
        minutes: svc.minutes,
        day,
        start_time: pickedTime,
        client_name: form.name.trim(),
        client_phone: form.country + phoneDigits,
        notes: form.notes.trim(),
      })
      setDone({ ...res, client_name: form.name.trim() })
    } catch (err) {
      setError(err.message)
      // Si solo puede reservar por WhatsApp, se queda la hora elegida para armar el mensaje.
      if (err.message !== WHATSAPP_ONLY) {
        setTime(null)
        refresh()
      }
    } finally {
      setSending(false)
    }
  }

  function reset() {
    setDone(null)
    setDay(null)
    setTime(null)
    setForm((f) => ({ ...f, notes: '' }))
    refresh()
  }

  return (
    <section className="container section" aria-labelledby="reservar-title">
      <div className="section-head">
        <div className="stack-8">
          <p className="eyebrow">RESERVA EN LÍNEA</p>
          <h1 id="reservar-title" className="display h2">Agenda tu cita</h1>
        </div>
        <p className="muted narrow">Elige servicio, día y hora. Tu lugar queda apartado al instante.</p>
      </div>

      {DEMO && (
        <p className="notice">
          Modo prueba: las citas se guardan solo en este navegador hasta conectar la base de datos (ver README).
        </p>
      )}

      {done ? (
        <div className="card booked" role="status">
          <span className="booked-check" aria-hidden="true">✓</span>
          <h3 className="display h3">¡Listo, {done.client_name.split(' ')[0]}!</h3>
          <p className="lead">
            {done.service} · {formatDate(done.day)} a las {formatTime(done.start_time)}
          </p>
          <div className="code-box">
            <span className="muted small">Tu código de cita</span>
            <strong>{done.code}</strong>
            <span className="muted small">Guárdalo: con él y tu teléfono puedes consultar o cancelar.</span>
          </div>
          <div className="row center">
            <a className="btn btn-accent" href={calendarLink(done)} target="_blank" rel="noopener noreferrer">
              Agregar a mi calendario
            </a>
            <button type="button" className="btn btn-outline" onClick={reset}>
              Hacer otra cita
            </button>
          </div>
          <div className="muted small stack-4">
            {policies.map((p) => (
              <span key={p}>{p}</span>
            ))}
          </div>
        </div>
      ) : (
        <form className="booking" onSubmit={submit}>
          <fieldset className="step">
            <legend>
              <span className="step-n">1</span> Servicio
            </legend>
            <div className="grid pick-services">
              {services.map((s) => (
                <label key={s.name} className={`pick ${service === s.name ? 'pick-on' : ''}`}>
                  <input
                    type="radio"
                    name="service"
                    value={s.name}
                    checked={service === s.name}
                    onChange={() => onService(s.name)}
                  />
                  <span className="pick-name">{s.name}</span>
                  <span className="price">${s.price}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="step" disabled={!svc}>
            <legend>
              <span className="step-n">2</span> Día
            </legend>
            <DayPicker
              days={days}
              slotsByDay={slotsByDay}
              loading={loading}
              value={day}
              disabled={!svc}
              onChange={(d) => {
                setDay(d)
                setTime(null)
              }}
            />
          </fieldset>

          <fieldset className="step" disabled={!day}>
            <legend>
              <span className="step-n">3</span> Hora
            </legend>
            {!day ? (
              <p className="muted">{svc ? 'Elige un día para ver las horas libres.' : 'Primero elige un servicio.'}</p>
            ) : (
              <TimePicker slots={slotsByDay[day]} value={pickedTime} onChange={setTime} />
            )}
          </fieldset>

          <fieldset className="step" disabled={!pickedTime}>
            <legend>
              <span className="step-n">4</span> Tus datos
            </legend>
            <div className="fields">
              <label className="field">
                <span>Nombre</span>
                <input
                  required
                  autoComplete="name"
                  maxLength={80}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Cómo te llamas"
                />
              </label>
              <label className="field">
                <span>Teléfono (WhatsApp)</span>
                <span className="phone">
                  <select
                    aria-label="País"
                    value={form.country}
                    onChange={(e) => setForm({ ...form, country: e.target.value })}
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="10 dígitos"
                  />
                </span>
              </label>
              <label className="field field-wide">
                <span>
                  Notas <span className="muted">(opcional)</span>
                </span>
                <input
                  maxLength={300}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Ej. fade bajo, traigo foto de referencia"
                />
              </label>
            </div>
          </fieldset>

          {(error || loadError) && (
            <p className="error" role="alert">
              {error || loadError}
              {error === WHATSAPP_ONLY && contact.whatsapp && (
                <>
                  {' '}
                  <a
                    href={waLink(contact.whatsapp, `Hola, quiero agendar ${svc ? `un ${svc.name.toLowerCase()}` : 'una cita'}${day ? ` el ${formatDate(day)}` : ''}${pickedTime ? ` a las ${formatTime(pickedTime)}` : ''}. Soy ${form.name.trim()}.`)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Abrir WhatsApp
                  </a>
                </>
              )}
            </p>
          )}

          <div className="booking-foot">
            <p className="summary">
              {svc ? (
                <>
                  <strong>{svc.name}</strong> · ${svc.price}
                  {day && <> · {formatDate(day)}</>}
                  {pickedTime && <> · {formatTime(pickedTime)}</>}
                </>
              ) : (
                <span className="muted">Elige un servicio para empezar.</span>
              )}
            </p>
            <button type="submit" className="btn btn-accent btn-lg" disabled={!canSubmit}>
              {sending ? 'Apartando…' : 'Confirmar cita'}
            </button>
          </div>
        </form>
      )}

      <MyAppointment />
    </section>
  )
}

function MyAppointment() {
  const { contact } = useSettings()
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState('')
  const [phone, setPhone] = useState('')
  const [country, setCountry] = useState('52')
  const [result, setResult] = useState(undefined)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [moving, setMoving] = useState(false)

  const fullPhone = country + phone.replace(/\D/g, '')

  async function search(e) {
    e.preventDefault()
    setBusy(true)
    setMsg('')
    setMoving(false)
    try {
      setResult(await findAppointment(code, fullPhone))
    } catch (err) {
      setMsg(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function cancel() {
    if (!confirm('¿Seguro que quieres cancelar tu cita?')) return
    setBusy(true)
    setMsg('')
    try {
      await cancelAppointment(code, fullPhone)
      setResult({ ...result, status: 'cancelada' })
      setMsg('Tu cita quedó cancelada.')
    } catch (err) {
      setMsg(err.message)
    } finally {
      setBusy(false)
    }
  }

  const STATUS = { confirmada: 'Confirmada', completada: 'Completada', no_asistio: 'No asististe', cancelada: 'Cancelada' }

  return (
    <div className="card my-appt">
      <button type="button" className="my-appt-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        ¿Ya tienes cita? Consúltala, cámbiala o cancélala <span aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
      {open && (
        <div className="stack-16">
          <form className="fields" onSubmit={search}>
            <label className="field">
              <span>Código</span>
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                maxLength={6}
                placeholder="Ej. 4F7K2A"
              />
            </label>
            <label className="field">
              <span>Teléfono</span>
              <span className="phone">
                <select aria-label="País" value={country} onChange={(e) => setCountry(e.target.value)}>
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input required type="tel" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </span>
            </label>
            <button className="btn btn-outline" disabled={busy}>
              Buscar
            </button>
          </form>
          {result === null && <p className="muted">No encontramos esa cita. Revisa el código y el teléfono.</p>}
          {result && (
            <div className="found">
              <div>
                <strong>{result.service}</strong> · {formatDate(result.day)} · {formatTime(result.start_time)}
                <div className="muted small">Estado: {STATUS[result.status]}</div>
              </div>
              {result.status === 'confirmada' && !moving && (
                <div className="row">
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => {
                      setMoving(true)
                      setMsg('')
                    }}
                    disabled={busy}
                  >
                    Cambiar día u hora
                  </button>
                  <button type="button" className="btn btn-outline btn-danger" onClick={cancel} disabled={busy}>
                    Cancelar cita
                  </button>
                </div>
              )}
            </div>
          )}
          {result && moving && (
            <Reschedule
              appt={result}
              onCancel={() => setMoving(false)}
              onSave={async (day, start) => {
                const updated = await rescheduleAppointment(code, fullPhone, day, start)
                setResult(updated)
                setMoving(false)
                setMsg(`Listo: tu cita quedó el ${formatDate(updated.day)} a las ${formatTime(updated.start_time)}.`)
              }}
            />
          )}
          {msg && <p className="muted">{msg}</p>}
          {result?.status === 'confirmada' && contact.whatsapp && (
            <a
              className="link-btn muted small"
              href={waLink(contact.whatsapp, `Hola, tengo una duda con mi cita ${result.code}`)}
              target="_blank"
              rel="noopener noreferrer"
            >
              ¿Dudas? Escríbenos por WhatsApp
            </a>
          )}
        </div>
      )}
    </div>
  )
}

/** Elegir nuevo día y hora para una cita que ya existe (misma duración). */
function Reschedule({ appt, onCancel, onSave }) {
  const days = useDays(useSettings().booking.daysAhead)
  const minutes = toMinutes(appt.end_time) - toMinutes(appt.start_time)
  const { slotsByDay, loading, error: loadError, refresh } = useSlots(days, minutes, appt)
  const [day, setDay] = useState(null)
  const [time, setTime] = useState(null)
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  const pickedTime = day && slotsByDay[day]?.includes(time) ? time : null
  const same = day === appt.day && pickedTime === appt.start_time

  async function save() {
    setSending(true)
    setError('')
    try {
      await onSave(day, pickedTime)
    } catch (err) {
      setError(err.message)
      setTime(null)
      refresh()
      setSending(false)
    }
  }

  return (
    <div className="reschedule stack-16">
      <p className="muted small">
        Ahora: {formatDate(appt.day)} a las {formatTime(appt.start_time)}. Elige el nuevo día y hora.
      </p>
      <DayPicker
        days={days}
        slotsByDay={slotsByDay}
        loading={loading}
        value={day}
        onChange={(d) => {
          setDay(d)
          setTime(null)
        }}
      />
      {day && <TimePicker slots={slotsByDay[day]} value={pickedTime} onChange={setTime} />}
      {(error || loadError) && (
        <p className="error" role="alert">
          {error || loadError}
        </p>
      )}
      <div className="row">
        <button type="button" className="btn btn-accent" disabled={!pickedTime || same || sending} onClick={save}>
          {sending ? 'Guardando…' : pickedTime ? `Cambiar a ${formatTime(pickedTime)}` : 'Elige día y hora'}
        </button>
        <button type="button" className="btn btn-outline" onClick={onCancel} disabled={sending}>
          No cambiar
        </button>
      </div>
    </div>
  )
}

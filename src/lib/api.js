import { createClient } from '@supabase/supabase-js'
import { addDays, fromMinutes, nowLocal, toMinutes } from './time.js'

/**
 * Toda la comunicación con la agenda pasa por aquí.
 *
 * - Con VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (archivo .env.local) usa la base de datos real.
 * - Sin ellas funciona en "modo prueba": las citas se guardan solo en este navegador,
 *   para poder ver y probar todo antes de conectar la base de datos.
 */

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
export const DEMO = !url || !key

const sb = DEMO ? null : createClient(url, key)

const hhmm = (t) => (t ? t.slice(0, 5) : t)
const normalize = (a) => ({ ...a, start_time: hhmm(a.start_time), end_time: hhmm(a.end_time) })
const digits = (s) => String(s ?? '').replace(/\D/g, '')

async function rpc(name, args) {
  const { data, error } = await sb.rpc(name, args)
  if (error) throw new Error(error.message)
  return data
}

async function q(promise) {
  const { data, error } = await promise
  if (error) throw new Error(error.message)
  return data
}

/* ------------------------- Modo prueba (localStorage) ------------------------- */

const LS_APPTS = 'elcutz-demo-appointments'
const LS_BLOCKS = 'elcutz-demo-blocks'
const LS_SESSION = 'elcutz-demo-session'
const read = (k) => JSON.parse(localStorage.getItem(k) || '[]')
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v))
const uid = () => crypto.randomUUID()
const makeCode = () => Math.random().toString(36).slice(2, 8).toUpperCase()

function demoBusy(from, to) {
  const appts = read(LS_APPTS).filter(
    (a) => a.day >= from && a.day <= to && (a.status === 'confirmada' || a.status === 'completada'),
  )
  const blocks = read(LS_BLOCKS)
    .filter((b) => b.day >= from && b.day <= to)
    .map((b) => ({ day: b.day, start_time: b.start_time ?? '00:00', end_time: b.end_time ?? '23:59' }))
  return [...appts, ...blocks].map(({ day, start_time, end_time }) => ({ day, start_time, end_time }))
}

function demoInsert(input, source) {
  const end = fromMinutes(toMinutes(input.start_time) + input.minutes)
  const s = toMinutes(input.start_time)
  const e = toMinutes(end)
  const clash = demoBusy(input.day, input.day).some((b) => s < toMinutes(b.end_time) && e > toMinutes(b.start_time))
  if (clash) throw new Error('Ese horario ya está ocupado. Elige otro.')
  const row = {
    id: uid(),
    code: makeCode(),
    status: 'confirmada',
    source,
    created_at: new Date().toISOString(),
    ...input,
    client_phone: digits(input.client_phone),
    end_time: end,
  }
  write(LS_APPTS, [...read(LS_APPTS), row])
  return row
}

/* ------------------------------- Público ------------------------------- */

/** Horas ocupadas (sin datos de clientes). */
export async function getBusy(from, to) {
  if (DEMO) return demoBusy(from, to)
  return (await rpc('get_busy', { p_from: from, p_to: to })).map(normalize)
}

/** Reserva desde la página. Regresa { code, day, start_time, end_time, service }. */
export async function bookAppointment({ service, price, minutes, day, start_time, client_name, client_phone, notes }) {
  if (DEMO) {
    const now = nowLocal()
    if (day < now.date || (day === now.date && toMinutes(start_time) <= now.minutes)) throw new Error('Esa hora ya pasó. Elige otra.')
    const active = read(LS_APPTS).filter(
      (a) => a.client_phone === digits(client_phone) && a.status === 'confirmada' && a.day >= now.date,
    )
    if (active.length >= 2) throw new Error('Ya tienes 2 citas pendientes con este teléfono. Cancela una o contáctanos.')
    return demoInsert({ service, price, minutes, day, start_time, client_name, client_phone, notes }, 'web')
  }
  const rows = await rpc('book_appointment', {
    p_service: service,
    p_price: price,
    p_minutes: minutes,
    p_day: day,
    p_start: start_time,
    p_name: client_name,
    p_phone: digits(client_phone),
    p_notes: notes || null,
  })
  return normalize(rows[0])
}

export async function findAppointment(code, phone) {
  if (DEMO) {
    const a = read(LS_APPTS).find((x) => x.code === code.trim().toUpperCase() && x.client_phone === digits(phone))
    return a ?? null
  }
  const rows = await rpc('find_appointment', { p_code: code, p_phone: digits(phone) })
  return rows[0] ? normalize(rows[0]) : null
}

export async function cancelAppointment(code, phone) {
  if (DEMO) {
    const list = read(LS_APPTS)
    const a = list.find((x) => x.code === code.trim().toUpperCase() && x.client_phone === digits(phone))
    if (!a) throw new Error('No encontramos esa cita. Revisa el código y el teléfono.')
    if (a.status !== 'confirmada') throw new Error('Esta cita ya no está activa.')
    const now = nowLocal()
    const minutesLeft =
      (Date.parse(`${a.day}T00:00Z`) - Date.parse(`${now.date}T00:00Z`)) / 60000 + toMinutes(a.start_time) - now.minutes
    if (minutesLeft < 24 * 60) throw new Error('Faltan menos de 24 h para tu cita. Escríbenos para cambiarla.')
    a.status = 'cancelada'
    write(LS_APPTS, list)
    return
  }
  await rpc('cancel_appointment', { p_code: code, p_phone: digits(phone) })
}

/* ------------------------------- Panel ------------------------------- */

export async function getSession() {
  if (DEMO) return localStorage.getItem(LS_SESSION) ? { email: 'modo prueba' } : null
  const { data } = await sb.auth.getSession()
  if (!data.session) return null
  const staff = await q(sb.from('staff').select('user_id').eq('user_id', data.session.user.id))
  if (!staff.length) {
    await sb.auth.signOut()
    throw new Error('Esta cuenta no tiene acceso al panel.')
  }
  return { email: data.session.user.email }
}

export async function signIn(email, password) {
  if (DEMO) {
    localStorage.setItem(LS_SESSION, '1')
    return getSession()
  }
  const { error } = await sb.auth.signInWithPassword({ email, password })
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Correo o contraseña incorrectos.' : error.message)
  return getSession()
}

export async function signOut() {
  if (DEMO) return localStorage.removeItem(LS_SESSION)
  await sb.auth.signOut()
}

/** Citas (con datos del cliente) entre dos fechas, incluidas. */
export async function listAppointments(from, to) {
  if (DEMO) {
    return read(LS_APPTS)
      .filter((a) => a.day >= from && a.day <= to)
      .sort((a, b) => (a.day + a.start_time).localeCompare(b.day + b.start_time))
  }
  const rows = await q(
    sb.from('appointments').select('*').gte('day', from).lte('day', to).order('day').order('start_time'),
  )
  return rows.map(normalize)
}

/** Historial de un año para la lista de clientes. */
export const listHistory = () => {
  const today = nowLocal().date
  return listAppointments(addDays(today, -365), addDays(today, 90))
}

export async function setStatus(id, status) {
  if (DEMO) {
    const list = read(LS_APPTS)
    const a = list.find((x) => x.id === id)
    if (status === 'confirmada' || status === 'completada') {
      const others = list.filter((x) => x.id !== id && x.day === a.day && ['confirmada', 'completada'].includes(x.status))
      const s = toMinutes(a.start_time)
      const e = toMinutes(a.end_time)
      if (others.some((o) => s < toMinutes(o.end_time) && e > toMinutes(o.start_time)))
        throw new Error('Ya hay otra cita a esa hora.')
    }
    a.status = status
    return write(LS_APPTS, list)
  }
  try {
    await q(sb.from('appointments').update({ status }).eq('id', id))
  } catch (e) {
    if (/no_overlap|exclusion/.test(e.message)) throw new Error('Ya hay otra cita a esa hora.')
    throw e
  }
}

/** Cita agregada a mano (alguien que llamó o llegó sin cita). */
export async function addManualAppointment(input) {
  if (DEMO) return demoInsert(input, 'manual')
  const end_time = fromMinutes(toMinutes(input.start_time) + input.minutes)
  try {
    const rows = await q(
      sb
        .from('appointments')
        .insert({
          ...input,
          client_phone: digits(input.client_phone),
          notes: input.notes || null,
          end_time,
          code: makeCode(),
          source: 'manual',
        })
        .select(),
    )
    return normalize(rows[0])
  } catch (e) {
    if (/no_overlap|exclusion/.test(e.message)) throw new Error('Ese horario ya está ocupado.')
    throw e
  }
}

export async function listBlocks(from, to) {
  if (DEMO) return read(LS_BLOCKS).filter((b) => b.day >= from && b.day <= to)
  return (await q(sb.from('blocks').select('*').gte('day', from).lte('day', to).order('day'))).map(normalize)
}

/** start_time/end_time vacíos = todo el día. */
export async function addBlock({ day, start_time = null, end_time = null, reason = '' }) {
  if (DEMO) return write(LS_BLOCKS, [...read(LS_BLOCKS), { id: uid(), day, start_time, end_time, reason }])
  await q(sb.from('blocks').insert({ day, start_time, end_time, reason: reason || null }))
}

export async function removeBlock(id) {
  if (DEMO) return write(LS_BLOCKS, read(LS_BLOCKS).filter((b) => b.id !== id))
  await q(sb.from('blocks').delete().eq('id', id))
}

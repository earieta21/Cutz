import { createClient } from '@supabase/supabase-js'
import { getSettings } from './settings.js'
import { addDays, fromMinutes, hoursFor, nowLocal, toMinutes } from './time.js'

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
const LS_SETTINGS = 'elcutz-demo-settings'
const read = (k) => JSON.parse(localStorage.getItem(k) || '[]')
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v))
const uid = () => crypto.randomUUID()
const makeCode = () => Math.random().toString(36).slice(2, 8).toUpperCase()
const ACTIVE = ['confirmada', 'completada']

function demoBusy(from, to) {
  const appts = read(LS_APPTS).filter(
    (a) => a.day >= from && a.day <= to && (a.status === 'confirmada' || a.status === 'completada'),
  )
  const blocks = read(LS_BLOCKS)
    .filter((b) => b.day >= from && b.day <= to)
    .map((b) => ({ day: b.day, start_time: b.start_time ?? '00:00', end_time: b.end_time ?? '23:59' }))
  return [...appts, ...blocks].map(({ day, start_time, end_time }) => ({ day, start_time, end_time }))
}

/** ¿Choca [start, end) con otra cita activa (o con un bloqueo, si withBlocks)? */
function demoClash(day, start_time, end_time, { excludeId = null, withBlocks = true } = {}) {
  const s = toMinutes(start_time)
  const e = toMinutes(end_time)
  const overlaps = (b) => s < toMinutes(b.end_time) && e > toMinutes(b.start_time)
  const appts = read(LS_APPTS).filter((a) => a.id !== excludeId && a.day === day && ACTIVE.includes(a.status))
  if (appts.some(overlaps)) return 'appt'
  const blocks = read(LS_BLOCKS)
    .filter((b) => b.day === day)
    .map((b) => ({ start_time: b.start_time ?? '00:00', end_time: b.end_time ?? '23:59' }))
  if (withBlocks && blocks.some(overlaps)) return 'block'
  return null
}

/** Mismas reglas que check_booking_rules en schema.sql (solo para citas pedidas desde la página). */
function demoCheckRules(day, start_time, minutes) {
  const h = hoursFor(day)
  if (!h) throw new Error('Ese día está cerrado. Elige otro.')
  const s = toMinutes(start_time)
  if (s < toMinutes(h.open) || s + minutes > toMinutes(h.close)) throw new Error('Esa hora está fuera del horario. Elige otra.')
  const { minNoticeMinutes, daysAhead } = getSettings().booking
  if (minutesUntil(day, start_time) < minNoticeMinutes) throw new Error('Esa hora ya no se puede reservar. Elige otra.')
  if (day > addDays(nowLocal().date, daysAhead - 1)) throw new Error('Todavía no se puede reservar ese día.')
}

/** Minutos que faltan para una cita (hora de Tijuana). */
function minutesUntil(day, start_time) {
  const now = nowLocal()
  return (Date.parse(`${day}T00:00Z`) - Date.parse(`${now.date}T00:00Z`)) / 60000 + toMinutes(start_time) - now.minutes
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

/** Mensaje para clientes marcados como "No puede reservar en línea" (no dice que están bloqueados). */
export const WHATSAPP_ONLY = 'Para reservar, escríbenos por WhatsApp.'
const demoFlag = (phone) => read('elcutz-demo-clients').find((c) => c.phone === digits(phone))?.flag ?? 'ninguno'

/** Reserva desde la página. Regresa { code, day, start_time, end_time, service }. */
export async function bookAppointment({ service, price, minutes, day, start_time, client_name, client_phone, notes }) {
  if (DEMO) {
    if (demoFlag(client_phone) === 'no_reservar') throw new Error(WHATSAPP_ONLY)
    const now = nowLocal()
    if (day < now.date || (day === now.date && toMinutes(start_time) <= now.minutes)) throw new Error('Esa hora ya pasó. Elige otra.')
    const active = read(LS_APPTS).filter(
      (a) => a.client_phone === digits(client_phone) && a.status === 'confirmada' && a.day >= now.date,
    )
    if (active.length >= 2) throw new Error('Ya tienes 2 citas pendientes con este teléfono. Cancela una o contáctanos.')
    // Igual que en la base de datos: precio y duración salen de los Ajustes, y se respeta el horario.
    const svc = getSettings().services.find((x) => x.name === service.trim())
    if (!svc) throw new Error('Ese servicio ya no está disponible. Recarga la página.')
    demoCheckRules(day, start_time, svc.minutes)
    return demoInsert({ service: svc.name, price: svc.price, minutes: svc.minutes, day, start_time, client_name, client_phone, notes }, 'web')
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
    if (minutesUntil(a.day, a.start_time) < 24 * 60)
      throw new Error('Faltan menos de 24 h para tu cita. Escríbenos para cambiarla.')
    a.status = 'cancelada'
    write(LS_APPTS, list)
    return
  }
  await rpc('cancel_appointment', { p_code: code, p_phone: digits(phone) })
}

/** El cliente cambia el día u hora de su cita (misma regla de 24 h que cancelar). Regresa la cita actualizada. */
export async function rescheduleAppointment(code, phone, day, start_time) {
  if (DEMO) {
    const list = read(LS_APPTS)
    const a = list.find((x) => x.code === code.trim().toUpperCase() && x.client_phone === digits(phone))
    if (!a) throw new Error('No encontramos esa cita. Revisa el código y el teléfono.')
    if (a.status !== 'confirmada') throw new Error('Esta cita ya no está activa.')
    if (minutesUntil(a.day, a.start_time) < 24 * 60)
      throw new Error('Faltan menos de 24 h para tu cita. Escríbenos para cambiarla.')
    if (demoFlag(a.client_phone) === 'no_reservar') throw new Error('Para cambiar tu cita, escríbenos por WhatsApp.')
    if (minutesUntil(day, start_time) <= 0) throw new Error('Esa hora ya pasó. Elige otra.')
    if (day > addDays(nowLocal().date, 90)) throw new Error('Solo se puede reservar con hasta 90 días de anticipación.')
    const end_time = fromMinutes(toMinutes(start_time) + a.minutes)
    if (toMinutes(end_time) <= toMinutes(start_time) || toMinutes(start_time) + a.minutes >= 24 * 60)
      throw new Error('El servicio no cabe en ese horario.')
    demoCheckRules(day, start_time, a.minutes)
    const clash = demoClash(day, start_time, end_time, { excludeId: a.id })
    if (clash === 'block') throw new Error('Ese horario no está disponible. Elige otro.')
    if (clash) throw new Error('Alguien acaba de apartar esa hora. Elige otra.')
    Object.assign(a, { day, start_time, end_time })
    write(LS_APPTS, list)
    return a
  }
  const rows = await rpc('reschedule_appointment', { p_code: code, p_phone: digits(phone), p_day: day, p_start: start_time })
  return normalize(rows[0])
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
  // Supabase regresa máximo 1000 filas por consulta: se pide en páginas.
  const PAGE = 1000
  const rows = []
  for (let i = 0; ; i += PAGE) {
    const page = await q(
      sb
        .from('appointments')
        .select('*')
        .gte('day', from)
        .lte('day', to)
        .order('day')
        .order('start_time')
        .order('id')
        .range(i, i + PAGE - 1),
    )
    rows.push(...page)
    if (page.length < PAGE) break
  }
  return rows.map(normalize)
}

/** Todas las citas hasta una fecha (para reportes: saber quién es cliente nuevo). */
export const listAllUntil = (to) => listAppointments('2000-01-01', to)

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

/** El barbero mueve una cita a otro día u hora (misma duración). */
export async function moveAppointment(id, day, start_time) {
  if (DEMO) {
    const list = read(LS_APPTS)
    const a = list.find((x) => x.id === id)
    if (!a) throw new Error('Esa cita ya no existe.')
    const end_time = fromMinutes(toMinutes(start_time) + a.minutes)
    if (toMinutes(start_time) + a.minutes >= 24 * 60) throw new Error('La cita no cabe en ese horario.')
    if (ACTIVE.includes(a.status) && demoClash(day, start_time, end_time, { excludeId: id, withBlocks: false }))
      throw new Error('Ya hay otra cita a esa hora.')
    Object.assign(a, { day, start_time, end_time })
    return write(LS_APPTS, list)
  }
  const [row] = await q(sb.from('appointments').select('minutes').eq('id', id))
  if (!row) throw new Error('Esa cita ya no existe.')
  if (toMinutes(start_time) + row.minutes >= 24 * 60) throw new Error('La cita no cabe en ese horario.')
  const end_time = fromMinutes(toMinutes(start_time) + row.minutes)
  try {
    await q(sb.from('appointments').update({ day, start_time, end_time }).eq('id', id))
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

/* ------------------------------- Fichas de clientes ------------------------------- */

const LS_CLIENTS = 'elcutz-demo-clients' // también lo lee demoFlag()

/** Fichas guardadas: [{ phone, notes, flag, updated_at }]. */
export async function listClients() {
  if (DEMO) return read(LS_CLIENTS)
  return q(sb.from('clients').select('*'))
}

/** Todas las citas de un teléfono (historial completo de la ficha), la más reciente primero. */
export async function listClientAppointments(phone) {
  const p = digits(phone)
  if (DEMO) {
    return read(LS_APPTS)
      .filter((a) => a.client_phone === p)
      .sort((a, b) => (b.day + b.start_time).localeCompare(a.day + a.start_time))
  }
  const rows = await q(
    sb.from('appointments').select('*').eq('client_phone', p).order('day', { ascending: false }).order('start_time', { ascending: false }),
  )
  return rows.map(normalize)
}

/** Guarda (o crea) la ficha de un cliente. Solo cambia los campos que se mandan. */
export async function saveClient(phone, changes) {
  const p = digits(phone)
  const updated_at = new Date().toISOString()
  if (DEMO) {
    const list = read(LS_CLIENTS)
    const c = list.find((x) => x.phone === p)
    if (c) Object.assign(c, changes, { updated_at })
    else list.push({ phone: p, notes: null, flag: 'ninguno', ...changes, updated_at })
    return write(LS_CLIENTS, list)
  }
  await q(sb.from('clients').upsert({ phone: p, ...changes, updated_at }, { onConflict: 'phone' }))
}

/* ------------------------------- Datos de prueba ------------------------------- */

const DEMO_PEOPLE = [
  'Juan Pérez', 'Luis Hernández', 'Carlos Ramírez', 'Miguel Torres', 'Jorge Castillo', 'Diego Morales',
  'Andrés Silva', 'Fernando Ruiz', 'Ricardo Vega', 'Alejandro Cruz', 'Iván Flores', 'Óscar Medina',
  'Raúl Ortiz', 'Sergio Navarro', 'Pablo Reyes', 'Héctor Soto', 'Daniel Rojas', 'Mario Herrera',
  'Arturo Mendoza', 'Kevin López', 'Brandon García', 'Emilio Díaz', 'Tomás Aguilar', 'Rodrigo Vargas',
  'Hugo Campos', 'Adrián Ibarra', 'Gael Romero', 'Santiago Lara', 'Mateo Fuentes', 'Joel Peña',
]

/**
 * Solo modo prueba: llena ~2 meses hacia atrás y 2 semanas hacia adelante con citas falsas
 * (marcadas con demo: true para poder borrarlas). Regresa cuántas creó.
 */
export function seedDemoData({ weeklyHours, services, slotMinutes = 60 }) {
  if (!DEMO) throw new Error('Solo disponible en modo prueba.')
  clearDemoData()
  // Generador con semilla: siempre salen los mismos datos.
  let seed = 7
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  const pick = (arr) => arr[Math.floor(rand() * arr.length)]
  // Unos clientes vienen seguido y otros solo una vez.
  const people = DEMO_PEOPLE.map((name, i) => ({ name, phone: `52664${String(1000000 + i * 7919).slice(-7)}`, weight: i < 8 ? 5 : i < 18 ? 2 : 1 }))
  const pool = people.flatMap((p) => Array(p.weight).fill(p))

  const now = nowLocal()
  const existing = read(LS_APPTS)
  const rows = []
  for (let d = addDays(now.date, -62); d <= addDays(now.date, 14); d = addDays(d, 1)) {
    const hours = weeklyHours.find((h) => h.day === new Date(`${d}T12:00Z`).getUTCDay())
    if (!hours) continue
    const busyDay = [5, 6].includes(new Date(`${d}T12:00Z`).getUTCDay()) // viernes y sábado se llenan más
    for (let t = toMinutes(hours.open); t + 60 <= toMinutes(hours.close); t += Math.max(slotMinutes, 60)) {
      if (rand() > (busyDay ? 0.8 : 0.55)) continue
      const start_time = fromMinutes(t)
      const svc = pick(services)
      const end_time = fromMinutes(t + svc.minutes)
      const clash = [...existing, ...rows].some(
        (a) => a.day === d && ['confirmada', 'completada'].includes(a.status) && toMinutes(start_time) < toMinutes(a.end_time) && toMinutes(end_time) > toMinutes(a.start_time),
      )
      if (clash || toMinutes(end_time) > toMinutes(hours.close)) continue
      const past = d < now.date || (d === now.date && t + svc.minutes <= now.minutes)
      const r = rand()
      const status = past ? (r < 0.84 ? 'completada' : r < 0.93 ? 'no_asistio' : 'cancelada') : r < 0.92 ? 'confirmada' : 'cancelada'
      const person = pick(pool)
      rows.push({
        id: uid(),
        code: makeCode(),
        status,
        source: rand() < 0.75 ? 'web' : 'manual',
        created_at: new Date().toISOString(),
        service: svc.name,
        price: svc.price,
        minutes: svc.minutes,
        day: d,
        start_time,
        end_time,
        client_name: person.name,
        client_phone: person.phone,
        notes: null,
        demo: true,
      })
    }
  }
  write(LS_APPTS, [...existing, ...rows])
  return rows.length
}

/** Solo modo prueba: borra las citas falsas generadas (las que hiciste tú se quedan). */
export function clearDemoData() {
  if (!DEMO) return 0
  const list = read(LS_APPTS)
  const keep = list.filter((a) => !a.demo)
  write(LS_APPTS, keep)
  return list.length - keep.length
}

/* ------------------------------- Ajustes ------------------------------- */

/** Configuración guardada (horario, servicios, políticas, reglas, contacto) o null si no hay. */
export async function fetchSettings() {
  if (DEMO) return JSON.parse(localStorage.getItem(LS_SETTINGS) || 'null')
  const rows = await q(sb.from('settings').select('data').eq('id', 1))
  return rows[0]?.data ?? null
}

/** Solo el barbero (tabla staff) puede guardar. */
export async function saveSettings(data) {
  if (DEMO) return localStorage.setItem(LS_SETTINGS, JSON.stringify(data))
  await q(sb.from('settings').upsert({ id: 1, data, updated_at: new Date().toISOString() }))
}

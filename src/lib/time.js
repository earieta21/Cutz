import { booking } from '../data/elcutz.js'
import { getSettings } from './settings.js'

/** Fechas como 'AAAA-MM-DD' y horas como 'HH:MM', siempre en hora de Tijuana. */

export const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const DAY_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

export function toMinutes(hhmm) {
  const [h, m] = hhmm.slice(0, 5).split(':').map(Number)
  return h * 60 + m
}

export function fromMinutes(min) {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
}

export function formatTime(hhmm) {
  const [h, m] = hhmm.slice(0, 5).split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`
}

/** Fecha y minutos actuales en Tijuana. */
export function nowLocal() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: booking.timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date())
      .map((p) => [p.type, p.value]),
  )
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) }
}

const asUTC = (date) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

export function addDays(date, n) {
  const d = asUTC(date)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export const weekday = (date) => asUTC(date).getUTCDay()

export function dayParts(date) {
  const d = asUTC(date)
  return { short: DAY_SHORT[d.getUTCDay()], num: d.getUTCDate(), month: MONTHS[d.getUTCMonth()] }
}

/** "Martes 3 de dic." */
export function formatDate(date) {
  const d = asUTC(date)
  return `${DAY_NAMES[d.getUTCDay()]} ${d.getUTCDate()} de ${MONTHS[d.getUTCMonth()]}.`
}

/** 40 → "40 min", 60 → "1 h", 90 → "1 h 30 min". */
export function durationText(min) {
  const h = Math.floor(min / 60)
  const m = min % 60
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`
}

/** Horario de un día según los Ajustes (undefined = cerrado). */
export const hoursFor = (date, settings = getSettings()) => settings.weeklyHours.find((h) => h.day === weekday(date))

/**
 * Horas libres para un servicio en un día.
 * busy: [{ day, start_time, end_time }] de ese día.
 */
export function freeSlots(date, minutes, busy, settings = getSettings()) {
  const hours = hoursFor(date, settings)
  if (!hours) return []
  const open = toMinutes(hours.open)
  const close = toMinutes(hours.close)
  const now = nowLocal()
  const earliest = date === now.date ? now.minutes + settings.booking.minNoticeMinutes : -1
  const taken = busy.filter((b) => b.day === date).map((b) => [toMinutes(b.start_time), toMinutes(b.end_time)])

  const slots = []
  for (let t = open; t + minutes <= close; t += settings.booking.slotMinutes) {
    if (t < earliest) continue
    if (taken.some(([s, e]) => t < e && t + minutes > s)) continue
    slots.push(fromMinutes(t))
  }
  return slots
}

/** Teléfono para links de WhatsApp / llamada. */
export const waLink = (phone, text) => `https://wa.me/${phone}${text ? `?text=${encodeURIComponent(text)}` : ''}`

export function prettyPhone(phone) {
  const local = phone.slice(-10)
  const cc = phone.slice(0, -10)
  return `${cc ? `+${cc} ` : ''}${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`
}

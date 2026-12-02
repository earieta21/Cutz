import { useSyncExternalStore } from 'react'
import { booking, policies, services, shop, weeklyHours } from '../data/elcutz.js'

/**
 * Configuración que el barbero edita desde el panel (pestaña Ajustes):
 * horario, servicios, políticas, reglas de la agenda y contacto.
 *
 * Los valores de src/data/elcutz.js son el respaldo: se usan si la base de datos
 * no tiene configuración o no responde. Al abrir la página se cargan los guardados
 * (ver main.jsx) y quien use `useSettings()` se actualiza solo al guardar.
 */

export const DEFAULTS = {
  weeklyHours,
  services,
  policies,
  booking: {
    slotMinutes: booking.slotMinutes,
    daysAhead: booking.daysAhead,
    minNoticeMinutes: booking.minNoticeMinutes,
  },
  contact: { whatsapp: shop.whatsapp, phone: shop.phone },
}

/** Junta lo guardado con el respaldo, campo por campo, para que nunca falte nada. */
export function withDefaults(data) {
  const d = data && typeof data === 'object' ? data : {}
  const arr = (v, fallback) => (Array.isArray(v) ? v : fallback)
  return {
    weeklyHours: arr(d.weeklyHours, DEFAULTS.weeklyHours),
    services: arr(d.services, DEFAULTS.services).length ? arr(d.services, DEFAULTS.services) : DEFAULTS.services,
    policies: arr(d.policies, DEFAULTS.policies),
    booking: { ...DEFAULTS.booking, ...(d.booking ?? {}) },
    contact: { ...DEFAULTS.contact, ...(d.contact ?? {}) },
  }
}

let current = withDefaults(null)
const listeners = new Set()

export const getSettings = () => current

export function setSettings(data) {
  current = withDefaults(data)
  listeners.forEach((l) => l())
}

function subscribe(l) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const useSettings = () => useSyncExternalStore(subscribe, getSettings)

/** Revisa la configuración antes de guardarla. Regresa una lista de problemas (vacía = todo bien). */
export function validateSettings(s) {
  const errors = []
  const toMin = (t) => {
    const [h, m] = String(t).split(':').map(Number)
    return h * 60 + m
  }

  for (const h of s.weeklyHours) {
    if (!h.open || !h.close || toMin(h.close) <= toMin(h.open))
      errors.push(`Horario del ${DAY[h.day]}: la hora de cerrar debe ser después de la de abrir.`)
  }

  if (!s.services.length) errors.push('Debe haber al menos un servicio.')
  const names = new Set()
  s.services.forEach((sv, i) => {
    const label = sv.name?.trim() || `Servicio ${i + 1}`
    if (!sv.name?.trim()) errors.push(`${label}: falta el nombre.`)
    else if (names.has(sv.name.trim().toLowerCase())) errors.push(`Hay dos servicios llamados "${sv.name.trim()}".`)
    names.add(sv.name?.trim().toLowerCase())
    if (!Number.isInteger(sv.price) || sv.price < 0 || sv.price > 100000) errors.push(`${label}: el precio no es válido.`)
    if (!Number.isInteger(sv.minutes) || sv.minutes < 10 || sv.minutes > 480)
      errors.push(`${label}: la duración debe ser de 10 a 480 minutos.`)
  })

  const b = s.booking
  if (!Number.isInteger(b.daysAhead) || b.daysAhead < 1 || b.daysAhead > 90)
    errors.push('Los días para reservar por adelantado deben ser de 1 a 90.')

  for (const [k, label] of [
    ['whatsapp', 'WhatsApp'],
    ['phone', 'Teléfono'],
  ]) {
    const v = s.contact[k]
    if (v && !/^[0-9]{11,15}$/.test(v)) errors.push(`${label}: escribe el número completo con lada del país (p. ej. 52 664 123 4567).`)
  }
  return errors
}

const DAY = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

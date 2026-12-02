import { addDays, toMinutes, weekday } from './time.js'

/**
 * Cálculos de la pestaña "Números". Todo sale de la lista de citas; no guarda nada.
 * Fechas 'AAAA-MM-DD' en hora de Tijuana.
 */

const monthStart = (date) => `${date.slice(0, 7)}-01`
const lastDayOfMonth = (date) => addDays(monthStart(addDays(monthStart(date), 32)), -1)
/** Días entre dos fechas, incluidas. */
export const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00Z`) - Date.parse(`${from}T00:00Z`)) / 86_400_000) + 1

/**
 * Periodo elegido y el anterior con el que se compara.
 * kind: 'semana' | 'mes' | 'mes_pasado' | 'otro' (custom = { from, to }).
 * "Esta semana" y "Este mes" van hasta hoy y se comparan contra los mismos días del periodo anterior,
 * para que a mitad de mes no parezca que se ganó menos.
 */
export function periodFor(kind, today, custom) {
  if (kind === 'semana') {
    const from = addDays(today, -((weekday(today) + 6) % 7))
    return { from, to: today, prevFrom: addDays(from, -7), prevTo: addDays(today, -7), vs: 'vs. mismos días de la semana pasada' }
  }
  if (kind === 'mes') {
    const from = monthStart(today)
    const prevFrom = monthStart(addDays(from, -1))
    const sameDay = `${prevFrom.slice(0, 8)}${today.slice(8)}`
    const prevEnd = lastDayOfMonth(prevFrom)
    return { from, to: today, prevFrom, prevTo: sameDay < prevEnd ? sameDay : prevEnd, vs: 'vs. mismos días del mes pasado' }
  }
  if (kind === 'mes_pasado') {
    const from = monthStart(addDays(monthStart(today), -1))
    const prevFrom = monthStart(addDays(from, -1))
    return { from, to: lastDayOfMonth(from), prevFrom, prevTo: lastDayOfMonth(prevFrom), vs: 'vs. el mes anterior' }
  }
  const { from, to } = custom
  const n = daysBetween(from, to)
  return { from, to, prevFrom: addDays(from, -n), prevTo: addDays(from, -1), vs: `vs. los ${n} días anteriores` }
}

const BOOKED = ['confirmada', 'completada', 'no_asistio']

/**
 * all: todas las citas hasta `to` (se necesitan las anteriores para saber quién es cliente nuevo).
 */
export function computeStats(all, from, to) {
  const inRange = all.filter((a) => a.day >= from && a.day <= to)
  const done = inRange.filter((a) => a.status === 'completada')
  const noShows = inRange.filter((a) => a.status === 'no_asistio').length
  const revenue = done.reduce((s, a) => s + a.price, 0)

  // Primera visita terminada de cada teléfono, en todo el historial.
  const firstVisit = new Map()
  for (const a of all) {
    if (a.status !== 'completada') continue
    const f = firstVisit.get(a.client_phone)
    if (!f || a.day < f) firstVisit.set(a.client_phone, a.day)
  }
  const visitors = new Set(done.map((a) => a.client_phone))
  let newClients = 0
  for (const p of visitors) if (firstVisit.get(p) >= from) newClients++

  const byDay = []
  for (let d = from; d <= to; d = addDays(d, 1)) byDay.push({ day: d, revenue: 0, count: 0 })
  const dayIndex = new Map(byDay.map((r, i) => [r.day, i]))
  for (const a of done) {
    const r = byDay[dayIndex.get(a.day)]
    r.revenue += a.price
    r.count++
  }

  const svc = new Map()
  for (const a of done) {
    const s = svc.get(a.service) ?? { name: a.service, count: 0, revenue: 0 }
    s.count++
    s.revenue += a.price
    svc.set(a.service, s)
  }

  // Mapa de calor: citas apartadas (no canceladas) por día de la semana y hora de inicio.
  const heat = {}
  for (const a of inRange) {
    if (!BOOKED.includes(a.status)) continue
    const w = weekday(a.day)
    const h = Math.floor(toMinutes(a.start_time) / 60)
    heat[w] ??= {}
    heat[w][h] = (heat[w][h] ?? 0) + 1
  }

  return {
    revenue,
    completed: done.length,
    avgTicket: done.length ? Math.round(revenue / done.length) : 0,
    noShows,
    // Faltas sobre las citas que ya se resolvieron (vino o no vino); las canceladas no cuentan.
    noShowRate: done.length + noShows ? noShows / (done.length + noShows) : null,
    newClients,
    returningClients: visitors.size - newClients,
    byDay,
    services: [...svc.values()].sort((x, y) => y.count - x.count || y.revenue - x.revenue),
    heat,
  }
}

/** Cambio en % contra el periodo anterior; null si antes no había nada con qué comparar. */
export const change = (cur, prev) => (prev ? Math.round(((cur - prev) / prev) * 100) : null)

import { useCallback, useEffect, useMemo, useState } from 'react'
import { getBusy } from './api.js'
import { useSettings } from './settings.js'
import { addDays, freeSlots, nowLocal } from './time.js'

/** Los próximos `count` días, empezando hoy. */
export function useDays(count) {
  const today = nowLocal().date
  return useMemo(() => Array.from({ length: count }, (_, i) => addDays(today, i)), [today, count])
}

/**
 * Horas libres por día.
 * `exclude` = la cita que se está moviendo ({ day, start_time, end_time }): su propio lugar cuenta como libre.
 */
export function useSlots(days, minutes, exclude = null) {
  const [busy, setBusy] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [version, setVersion] = useState(0)
  const refresh = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    let alive = true
    getBusy(days[0], days.at(-1))
      .then((b) => {
        if (!alive) return
        setBusy(b)
        setError('')
      })
      .catch(() => alive && setError('No pudimos cargar los horarios. Revisa tu conexión e intenta de nuevo.'))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [days, version])

  const settings = useSettings() // al cambiar horario o reglas, se recalculan las horas
  const exDay = exclude?.day
  const exStart = exclude?.start_time
  const exEnd = exclude?.end_time
  const slotsByDay = useMemo(() => {
    if (!minutes) return {}
    let list = busy
    if (exDay) {
      const i = busy.findIndex((b) => b.day === exDay && b.start_time === exStart && b.end_time === exEnd)
      if (i >= 0) list = busy.filter((_, j) => j !== i)
    }
    return Object.fromEntries(days.map((d) => [d, freeSlots(d, minutes, list, settings)]))
  }, [busy, days, minutes, exDay, exStart, exEnd, settings])

  return { slotsByDay, loading, error, refresh }
}

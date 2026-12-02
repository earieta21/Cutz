import { useEffect, useRef } from 'react'
import { dayParts, formatDate, formatTime, hoursFor, nowLocal } from '../lib/time.js'

/**
 * Selector de día y hora compartido: página de reservar, "Cambiar día u hora" del cliente
 * y "Mover" del panel. Las horas libres salen de `useSlots` (src/lib/useSlots.js).
 */

export function DayPicker({ days, slotsByDay, loading, value, onChange, disabled = false }) {
  const today = nowLocal().date
  const ref = useRef(null)
  // Al abrir con un día ya elegido (p. ej. al mover una cita), que se vea sin tener que deslizar.
  useEffect(() => {
    const box = ref.current
    const on = box?.querySelector('.day-on')
    if (on) box.scrollLeft = on.offsetLeft - box.offsetLeft - 8
  }, [])
  return (
    <div className="days" role="radiogroup" aria-label="Día" ref={ref}>
      {days.map((d) => {
        const p = dayParts(d)
        const closed = !hoursFor(d)
        const full = !closed && !disabled && !loading && slotsByDay[d]?.length === 0
        return (
          <button
            key={d}
            type="button"
            role="radio"
            aria-checked={value === d}
            aria-label={`${formatDate(d)}${closed ? ', cerrado' : full ? ', lleno' : ''}`}
            className={`day ${value === d ? 'day-on' : ''}`}
            disabled={closed || full || disabled}
            onClick={() => onChange(d)}
          >
            <span className="day-w">{d === today ? 'Hoy' : p.short}</span>
            <span className="day-n">{p.num}</span>
            <span className="day-m">{closed ? 'cerrado' : full ? 'lleno' : p.month}</span>
          </button>
        )
      })}
    </div>
  )
}

export function TimePicker({ slots, value, onChange, disabled = false, empty = 'Ya no quedan horas este día. Prueba otro.' }) {
  if (!slots?.length) return <p className="muted">{empty}</p>
  return (
    <div className="times" role="radiogroup" aria-label="Hora">
      {slots.map((t) => (
        <button
          key={t}
          type="button"
          role="radio"
          aria-checked={value === t}
          className={`chip ${value === t ? 'chip-on' : ''}`}
          disabled={disabled}
          onClick={() => onChange(t)}
        >
          {formatTime(t)}
        </button>
      ))}
    </div>
  )
}

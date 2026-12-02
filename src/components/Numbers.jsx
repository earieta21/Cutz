import { useEffect, useMemo, useState } from 'react'
import { getSettings } from '../lib/settings.js'
import * as api from '../lib/api.js'
import { change, computeStats, periodFor } from '../lib/stats.js'
import { addDays, dayParts, formatTime, fromMinutes, nowLocal, toMinutes } from '../lib/time.js'

const money = (n) => `$${n.toLocaleString('es-MX')}`
const PERIODS = [
  ['semana', 'Esta semana'],
  ['mes', 'Este mes'],
  ['mes_pasado', 'Mes pasado'],
  ['otro', 'Otras fechas'],
]
// Lunes primero, como en la agenda.
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]
const W_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']

const shortDate = (d) => {
  const p = dayParts(d)
  return `${p.num} ${p.month}`
}
const rangeText = (from, to) => (from === to ? shortDate(from) : `${shortDate(from)} – ${shortDate(to)}`)
const hourLabel = (h) => formatTime(fromMinutes(h * 60)).replace(':00', '')

/** onDataChange: avisa al panel cuando se generan o borran datos de prueba. */
export default function Numbers({ onDataChange }) {
  const today = nowLocal().date
  const [kind, setKind] = useState('semana')
  const [custom, setCustom] = useState(() => ({ from: addDays(today, -29), to: today }))
  const [all, setAll] = useState(null)
  const [error, setError] = useState('')
  const [demoMsg, setDemoMsg] = useState('')

  const customOk = custom.from && custom.to && custom.from <= custom.to
  const period = periodFor(kind === 'otro' && !customOk ? 'semana' : kind, today, custom)

  const [tick, setTick] = useState(0)
  const load = () => setTick((t) => t + 1)

  useEffect(() => {
    let stale = false
    api
      .listAllUntil(period.to)
      .then((rows) => {
        if (stale) return
        setAll(rows)
        setError('')
      })
      .catch((e) => !stale && setError(e.message))
    return () => {
      stale = true
    }
  }, [period.to, tick])

  const cur = useMemo(() => all && computeStats(all, period.from, period.to), [all, period.from, period.to])
  const prev = useMemo(() => all && computeStats(all, period.prevFrom, period.prevTo), [all, period.prevFrom, period.prevTo])

  function seed() {
    const { weeklyHours, services, booking } = getSettings()
    const n = api.seedDemoData({ weeklyHours, services, slotMinutes: booking.slotMinutes })
    setDemoMsg(`Se crearon ${n} citas de prueba (2 meses atrás y 2 semanas adelante).`)
    load()
    onDataChange?.()
  }
  function clear() {
    const n = api.clearDemoData()
    setDemoMsg(n ? `Se borraron ${n} citas de prueba.` : 'No había citas de prueba generadas.')
    load()
    onDataChange?.()
  }

  return (
    <div className="stack-24">
      <div className="section-head">
        <h1 className="display h2">Números</h1>
        <p className="muted">{rangeText(period.from, period.to)}</p>
      </div>

      <div className="stack-8">
        <div className="row periods" role="group" aria-label="Periodo">
          {PERIODS.map(([id, label]) => (
            <button key={id} type="button" className={`chip ${kind === id ? 'chip-on' : ''}`} aria-pressed={kind === id} onClick={() => setKind(id)}>
              {label}
            </button>
          ))}
        </div>
        {kind === 'otro' && (
          <div className="fields fields-2">
            <label className="field">
              <span>Desde</span>
              <input type="date" value={custom.from} max={custom.to || undefined} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
            </label>
            <label className="field">
              <span>Hasta</span>
              <input type="date" value={custom.to} min={custom.from || undefined} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
            </label>
          </div>
        )}
        {kind === 'otro' && !customOk && <p className="error">Elige una fecha de inicio anterior a la final.</p>}
        <p className="muted small">Se compara {period.vs.replace('vs. ', 'con ')} ({rangeText(period.prevFrom, period.prevTo)}).</p>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!cur ? (
        !error && <p className="muted">Cargando…</p>
      ) : (
        <>
          <div className="kpis">
            <Kpi label="Ingresos" value={money(cur.revenue)} delta={change(cur.revenue, prev.revenue)} before={money(prev.revenue)} hint="Solo citas terminadas" />
            <Kpi label="Citas terminadas" value={cur.completed} delta={change(cur.completed, prev.completed)} before={prev.completed} />
            <Kpi label="Ticket promedio" value={money(cur.avgTicket)} delta={change(cur.avgTicket, prev.avgTicket)} before={money(prev.avgTicket)} />
            <Kpi
              label="Faltas"
              value={cur.noShowRate == null ? '—' : `${Math.round(cur.noShowRate * 100)} %`}
              points={cur.noShowRate == null || prev.noShowRate == null ? null : Math.round(cur.noShowRate * 100) - Math.round(prev.noShowRate * 100)}
              before={prev.noShowRate == null ? '—' : `${Math.round(prev.noShowRate * 100)} %`}
              hint={`${cur.noShows} ${cur.noShows === 1 ? 'no vino' : 'no vinieron'}`}
              lowerIsBetter
            />
            <Kpi label="Clientes nuevos" value={cur.newClients} delta={change(cur.newClients, prev.newClients)} before={prev.newClients} hint="Primera visita" />
            <Kpi
              label="Clientes que regresan"
              value={cur.returningClients}
              delta={change(cur.returningClients, prev.returningClients)}
              before={prev.returningClients}
              hint="Ya habían venido"
            />
          </div>

          <RevenueChart byDay={cur.byDay} />
          <ServicesChart list={cur.services} />
          <Heatmap heat={cur.heat} />
        </>
      )}

      {api.DEMO && (
        <section className="card demo-tools stack-8">
          <h2 className="h3-plain">Datos de prueba</h2>
          <p className="muted small">
            Llena la agenda con ~2 meses de citas falsas para probar los números. Solo existe en modo prueba y no toca las citas que hiciste tú.
          </p>
          <div className="row">
            <button type="button" className="btn btn-outline" onClick={seed}>
              Generar citas de prueba
            </button>
            <button type="button" className="btn btn-outline btn-danger" onClick={clear}>
              Borrar citas de prueba
            </button>
          </div>
          {demoMsg && <p className="small" role="status">{demoMsg}</p>}
        </section>
      )}
    </div>
  )
}

function Kpi({ label, value, delta, points, before, hint, lowerIsBetter = false }) {
  // delta = cambio en %, points = cambio en puntos (para porcentajes como las faltas).
  const d = points ?? delta
  const unit = points != null ? ' pts' : ' %'
  const good = d == null || d === 0 ? null : lowerIsBetter ? d < 0 : d > 0
  return (
    <div className="card kpi">
      <span className="kpi-label">{label}</span>
      <strong className="kpi-value">{value}</strong>
      <span className={`kpi-delta ${good == null ? '' : good ? 'up' : 'down'}`}>
        {d == null ? 'Sin datos para comparar' : d === 0 ? 'Igual que antes' : `${d > 0 ? '▲ +' : '▼ '}${d}${unit}`}
        <span className="muted"> · antes {before}</span>
      </span>
      {hint && <span className="muted small">{hint}</span>}
    </div>
  )
}

/** Ingresos por día (por semana si el periodo es largo). */
function RevenueChart({ byDay }) {
  const weekly = byDay.length > 62
  const bars = []
  if (weekly) {
    for (let i = 0; i < byDay.length; i += 7) {
      const chunk = byDay.slice(i, i + 7)
      bars.push({
        key: chunk[0].day,
        label: rangeText(chunk[0].day, chunk.at(-1).day),
        revenue: chunk.reduce((s, r) => s + r.revenue, 0),
        count: chunk.reduce((s, r) => s + r.count, 0),
      })
    }
  } else {
    for (const r of byDay) bars.push({ key: r.day, label: `${dayParts(r.day).short} ${shortDate(r.day)}`, revenue: r.revenue, count: r.count })
  }
  const max = Math.max(...bars.map((b) => b.revenue), 0)
  const best = bars.find((b) => b.revenue === max)
  const axis = [bars[0], bars[Math.floor((bars.length - 1) / 2)], bars.at(-1)].filter((b, i, arr) => arr.indexOf(b) === i)

  return (
    <section className="card chart stack-16" aria-label="Ingresos por día">
      <div className="chart-head">
        <h2 className="h3-plain">Ingresos por {weekly ? 'semana' : 'día'}</h2>
        {max > 0 && (
          <span className="muted small">
            Mejor: {best.label} · {money(max)}
          </span>
        )}
      </div>
      {max === 0 ? (
        <p className="muted">Todavía no hay citas terminadas en este periodo.</p>
      ) : (
        <>
          <div className="bars-wrap">
            <span className="bars-max muted">{money(max)}</span>
            <div className={`bars ${bars.length > 20 ? 'bars-dense' : ''}`}>
              {bars.map((b) => (
                <div
                  key={b.key}
                  className="bar-col"
                  tabIndex={0}
                  role="img"
                  aria-label={`${b.label}: ${money(b.revenue)}, ${b.count} citas`}
                  data-tip={`${b.label}\n${money(b.revenue)} · ${b.count} ${b.count === 1 ? 'cita' : 'citas'}`}
                >
                  <div className="bar" style={{ height: `${(b.revenue / max) * 100}%` }} />
                </div>
              ))}
            </div>
          </div>
          <div className="bars-axis muted small">
            {axis.map((b) => (
              <span key={b.key}>{weekly ? b.label.split(' – ')[0] : shortDate(b.key)}</span>
            ))}
          </div>
          <details className="chart-table">
            <summary className="link-btn muted">Ver como tabla</summary>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{weekly ? 'Semana' : 'Día'}</th>
                    <th>Citas</th>
                    <th>Ingresos</th>
                  </tr>
                </thead>
                <tbody>
                  {bars.map((b) => (
                    <tr key={b.key}>
                      <td>{b.label}</td>
                      <td>{b.count}</td>
                      <td>{money(b.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  )
}

function ServicesChart({ list }) {
  const max = Math.max(...list.map((s) => s.count), 0)
  return (
    <section className="card chart stack-16" aria-label="Servicios más vendidos">
      <h2 className="h3-plain">Servicios más vendidos</h2>
      {!list.length ? (
        <p className="muted">Sin citas terminadas en este periodo.</p>
      ) : (
        <div className="hbars">
          {list.map((s) => (
            <div key={s.name} className="hbar-row">
              <div className="hbar-text">
                <strong>{s.name}</strong>
                <span className="muted small">
                  {s.count} · {money(s.revenue)}
                </span>
              </div>
              <div className="hbar-track">
                <div className="hbar" style={{ width: `${(s.count / max) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

/** Día de la semana × hora: dónde se concentran las citas. */
function Heatmap({ heat }) {
  // Horas: las del horario más cualquier hora donde haya habido citas.
  const { weeklyHours } = getSettings()
  const hours = new Set()
  for (const h of weeklyHours) for (let t = toMinutes(h.open); t < toMinutes(h.close); t += 60) hours.add(Math.floor(t / 60))
  for (const w of Object.values(heat)) for (const h of Object.keys(w)) hours.add(Number(h))
  const cols = [...hours].sort((a, b) => a - b)
  const days = WEEK_ORDER.filter((w) => weeklyHours.some((h) => h.day === w) || heat[w])
  const max = Math.max(0, ...Object.values(heat).flatMap((w) => Object.values(w)))
  const total = Object.values(heat).reduce((s, w) => s + Object.values(w).reduce((x, y) => x + y, 0), 0)

  let peak = null
  for (const w of days) for (const h of cols) if ((heat[w]?.[h] ?? 0) === max && max > 0 && !peak) peak = { w, h }

  return (
    <section className="card chart stack-16" aria-label="Días y horas con más citas">
      <div className="chart-head">
        <h2 className="h3-plain">Días y horas con más citas</h2>
        {peak && (
          <span className="muted small">
            Más lleno: {W_SHORT[peak.w]} {hourLabel(peak.h)}
          </span>
        )}
      </div>
      {!total ? (
        <p className="muted">Sin citas en este periodo.</p>
      ) : (
        <>
          <div className="heat" style={{ gridTemplateColumns: `40px repeat(${cols.length}, minmax(0, 1fr))` }}>
            <span />
            {cols.map((h) => (
              <span key={h} className="heat-h muted">
                {hourLabel(h).replace(' ', '')}
              </span>
            ))}
            {days.map((w) => (
              <HeatRow key={w} w={w} cols={cols} heat={heat} max={max} />
            ))}
          </div>
          <p className="muted small">Cuenta las citas apartadas (terminadas, pendientes y las que no vinieron) por hora de inicio. Más rosa = más citas.</p>
        </>
      )}
    </section>
  )
}

function HeatRow({ w, cols, heat, max }) {
  return (
    <>
      <span className="heat-d muted">{W_SHORT[w]}</span>
      {cols.map((h) => {
        const n = heat[w]?.[h] ?? 0
        const tip = `${W_SHORT[w]} ${hourLabel(h)}: ${n} ${n === 1 ? 'cita' : 'citas'}`
        return (
          <span
            key={h}
            className={`heat-cell ${n / max > 0.55 ? 'heat-strong' : ''}`}
            style={{ '--a': n ? 0.12 + 0.88 * (n / max) : 0 }}
            tabIndex={0}
            role="img"
            aria-label={tip}
            data-tip={tip}
          >
            {n || ''}
          </span>
        )
      })}
    </>
  )
}

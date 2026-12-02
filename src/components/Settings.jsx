import { useEffect, useRef, useState } from 'react'
import * as api from '../lib/api.js'
import { getSettings, setSettings, useSettings, validateSettings, withDefaults } from '../lib/settings.js'
import { DAY_NAMES, durationText } from '../lib/time.js'

/**
 * Pestaña "Ajustes" del panel: el barbero cambia horario, servicios, políticas,
 * reglas de la agenda y contacto sin tocar código. Se guarda todo junto con un botón.
 */

const WEEK = [1, 2, 3, 4, 5, 6, 0] // la semana empieza en lunes
const DURATIONS = [15, 20, 30, 40, 45, 50, 60, 75, 90, 105, 120, 150, 180, 240]
const SLOT_STEPS = [15, 20, 30, 45, 60]
const NOTICE = [
  [0, 'Sin mínimo'],
  [30, '30 min antes'],
  [60, '1 hora antes'],
  [120, '2 horas antes'],
  [180, '3 horas antes'],
  [360, '6 horas antes'],
  [720, '12 horas antes'],
  [1440, '1 día antes'],
]

const clone = (x) => structuredClone(x)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const int = (v) => (v === '' ? NaN : Number.parseInt(v, 10))

/** Limpia lo escrito antes de validar y guardar. */
function tidy(d) {
  return withDefaults({
    ...d,
    weeklyHours: [...d.weeklyHours].sort((a, b) => WEEK.indexOf(a.day) - WEEK.indexOf(b.day)),
    services: d.services.map((s) => ({ ...s, name: s.name.trim(), description: s.description.trim() })),
    policies: d.policies.map((p) => p.trim()).filter(Boolean),
  })
}

export default function Settings({ notify, dirtyRef }) {
  const saved = useSettings()
  const [draft, setDraft] = useState(() => clone(saved))
  const [errors, setErrors] = useState([])
  const [saving, setSaving] = useState(false)
  const errorsRef = useRef(null)
  const dirty = !same(draft, saved)

  // Avisa al panel (para no cambiar de pestaña sin querer) y al navegador (para no cerrar sin guardar).
  useEffect(() => {
    dirtyRef.current = dirty
    if (!dirty) return
    const warn = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, dirtyRef])
  useEffect(() => () => (dirtyRef.current = false), [dirtyRef])

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }))

  async function save() {
    const clean = tidy(draft)
    const errs = validateSettings(clean)
    setErrors(errs)
    if (errs.length) {
      requestAnimationFrame(() => errorsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
      return
    }
    if (!confirm('¿Guardar los cambios? La página de citas los muestra desde este momento.')) return
    setSaving(true)
    try {
      await api.saveSettings(clean)
      setSettings(clean)
      setDraft(clone(getSettings()))
      notify({ text: 'Ajustes guardados. La página ya muestra los cambios.' })
    } catch (e) {
      setErrors([`No se pudo guardar: ${e.message}`])
    } finally {
      setSaving(false)
    }
  }

  function discard() {
    if (!confirm('¿Descartar los cambios que no has guardado?')) return
    setDraft(clone(saved))
    setErrors([])
  }

  return (
    <div className="stack-24 settings">
      <div className="section-head">
        <h1 className="display h2">Ajustes</h1>
        <a className="link-btn" href="#reservar" target="_blank" rel="noopener noreferrer">
          Ver la página de citas ↗
        </a>
      </div>

      {errors.length > 0 && (
        <div className="error" role="alert" ref={errorsRef}>
          <strong>Revisa esto antes de guardar:</strong>
          <ul>
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      <Hours hours={draft.weeklyHours} onChange={(weeklyHours) => set({ weeklyHours })} />
      <Services services={draft.services} onChange={(services) => set({ services })} />
      <Rules rules={draft.booking} onChange={(booking) => set({ booking })} />
      <Policies policies={draft.policies} onChange={(policies) => set({ policies })} />
      <Contact contact={draft.contact} onChange={(contact) => set({ contact })} />

      <div className={`card save-bar ${dirty ? 'save-bar-on' : ''}`}>
        <span className={dirty ? '' : 'muted'}>{dirty ? 'Tienes cambios sin guardar' : 'Todo está guardado'}</span>
        <span className="row">
          {dirty && (
            <button type="button" className="btn btn-outline" onClick={discard} disabled={saving}>
              Descartar
            </button>
          )}
          <button type="button" className="btn btn-accent" onClick={save} disabled={!dirty || saving}>
            {saving ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </span>
      </div>
    </div>
  )
}

function Block({ title, hint, children }) {
  return (
    <section className="card set-block">
      <div className="stack-4">
        <h2 className="h3-plain">{title}</h2>
        {hint && <p className="muted small">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

/* ------------------------------ Horario ------------------------------ */

function Hours({ hours, onChange }) {
  const byDay = new Map(hours.map((h) => [h.day, h]))
  const model = hours[0] ?? { open: '10:00', close: '19:00' }

  const toggle = (day, open) =>
    onChange(open ? [...hours, { day, open: model.open, close: model.close }] : hours.filter((h) => h.day !== day))
  const update = (day, patch) => onChange(hours.map((h) => (h.day === day ? { ...h, ...patch } : h)))
  const copyToAll = (from) => onChange(hours.map((h) => ({ ...h, open: from.open, close: from.close })))

  return (
    <Block title="Horario" hint="Los días cerrados no aparecen para reservar.">
      <div className="set-hours">
        {WEEK.map((d) => {
          const h = byDay.get(d)
          return (
            <div key={d} className={`set-hour ${h ? '' : 'set-hour-off'}`}>
              <label className="switch">
                <input type="checkbox" checked={!!h} onChange={(e) => toggle(d, e.target.checked)} />
                <span className="set-day">{DAY_NAMES[d]}</span>
              </label>
              {h ? (
                <span className="set-times">
                  <input
                    type="time"
                    step={900}
                    aria-label={`${DAY_NAMES[d]}: abre`}
                    value={h.open}
                    onChange={(e) => e.target.value && update(d, { open: e.target.value })}
                  />
                  <span className="muted">a</span>
                  <input
                    type="time"
                    step={900}
                    aria-label={`${DAY_NAMES[d]}: cierra`}
                    value={h.close}
                    onChange={(e) => e.target.value && update(d, { close: e.target.value })}
                  />
                  {hours.length > 1 && (
                    <button type="button" className="link-btn muted" onClick={() => copyToAll(h)}>
                      Usar en todos
                    </button>
                  )}
                </span>
              ) : (
                <span className="muted">Cerrado</span>
              )}
            </div>
          )
        })}
      </div>
    </Block>
  )
}

/* ------------------------------ Servicios ------------------------------ */

function Services({ services, onChange }) {
  const update = (i, patch) => onChange(services.map((s, j) => (j === i ? { ...s, ...patch } : s)))
  const move = (i, dir) => {
    const list = [...services]
    ;[list[i], list[i + dir]] = [list[i + dir], list[i]]
    onChange(list)
  }
  const remove = (i) => {
    const name = services[i].name.trim() || 'este servicio'
    if (confirm(`¿Quitar "${name}"? Las citas que ya están apartadas no cambian.`)) onChange(services.filter((_, j) => j !== i))
  }
  const add = () => onChange([...services, { name: '', price: 0, minutes: 60, description: '' }])

  return (
    <Block
      title="Servicios y precios"
      hint="El orden es el mismo en que aparecen en la página. Cambiar un precio no afecta las citas ya apartadas."
    >
      <div className="stack-16">
        {services.map((s, i) => {
          const durations = DURATIONS.includes(s.minutes) || !Number.isInteger(s.minutes) ? DURATIONS : [...DURATIONS, s.minutes].sort((a, b) => a - b)
          return (
            <div key={i} className="set-service">
              <div className="set-service-grid">
                <label className="field">
                  <span>Nombre</span>
                  <input value={s.name} maxLength={60} placeholder="Ej. Corte y barba" onChange={(e) => update(i, { name: e.target.value })} />
                </label>
                <label className="field">
                  <span>Precio (MXN)</span>
                  <span className="money-input">
                    <span aria-hidden="true">$</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={10}
                      value={Number.isNaN(s.price) ? '' : s.price}
                      onChange={(e) => update(i, { price: int(e.target.value) })}
                    />
                  </span>
                </label>
                <label className="field">
                  <span>Duración</span>
                  <select value={s.minutes} onChange={(e) => update(i, { minutes: int(e.target.value) })}>
                    {durations.map((m) => (
                      <option key={m} value={m}>
                        {durationText(m)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field set-service-desc">
                  <span>
                    Descripción <span className="muted">(opcional)</span>
                  </span>
                  <input
                    value={s.description}
                    maxLength={140}
                    placeholder="Lo que incluye"
                    onChange={(e) => update(i, { description: e.target.value })}
                  />
                </label>
              </div>
              <div className="row set-service-actions">
                <button type="button" className="btn btn-sm btn-outline" aria-label={`Subir ${s.name}`} disabled={i === 0} onClick={() => move(i, -1)}>
                  ↑
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  aria-label={`Bajar ${s.name}`}
                  disabled={i === services.length - 1}
                  onClick={() => move(i, 1)}
                >
                  ↓
                </button>
                <button type="button" className="btn btn-sm btn-outline btn-danger" onClick={() => remove(i)} disabled={services.length === 1}>
                  Quitar
                </button>
              </div>
            </div>
          )
        })}
        <button type="button" className="btn btn-outline" onClick={add}>
          + Agregar servicio
        </button>
      </div>
    </Block>
  )
}

/* ------------------------------ Reglas ------------------------------ */

function Rules({ rules, onChange }) {
  const set = (patch) => onChange({ ...rules, ...patch })
  const steps = SLOT_STEPS.includes(rules.slotMinutes) ? SLOT_STEPS : [...SLOT_STEPS, rules.slotMinutes].sort((a, b) => a - b)
  const notice = NOTICE.some(([v]) => v === rules.minNoticeMinutes) ? NOTICE : [...NOTICE, [rules.minNoticeMinutes, `${rules.minNoticeMinutes} min antes`]]
  return (
    <Block title="Reglas de la agenda">
      <div className="fields">
        <label className="field">
          <span>Las citas empiezan cada</span>
          <select value={rules.slotMinutes} onChange={(e) => set({ slotMinutes: int(e.target.value) })}>
            {steps.map((m) => (
              <option key={m} value={m}>
                {durationText(m)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Se puede reservar hasta</span>
          <span className="money-input">
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={90}
              value={Number.isNaN(rules.daysAhead) ? '' : rules.daysAhead}
              onChange={(e) => set({ daysAhead: int(e.target.value) })}
            />
            <span className="muted">días adelante</span>
          </span>
        </label>
        <label className="field">
          <span>Para el mismo día, reservar mínimo</span>
          <select value={rules.minNoticeMinutes} onChange={(e) => set({ minNoticeMinutes: int(e.target.value) })}>
            {notice.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </Block>
  )
}

/* ------------------------------ Políticas ------------------------------ */

function Policies({ policies, onChange }) {
  return (
    <Block title="Políticas" hint="Se muestran en la página y al confirmar una cita.">
      <div className="stack-8">
        {policies.map((p, i) => (
          <div key={i} className="set-policy">
            <input
              aria-label={`Política ${i + 1}`}
              value={p}
              maxLength={160}
              placeholder="Ej. Tolerancia de 10 min"
              onChange={(e) => onChange(policies.map((x, j) => (j === i ? e.target.value : x)))}
            />
            <button type="button" className="btn btn-sm btn-outline btn-danger" onClick={() => onChange(policies.filter((_, j) => j !== i))}>
              Quitar
            </button>
          </div>
        ))}
        <button type="button" className="btn btn-outline" onClick={() => onChange([...policies, ''])}>
          + Agregar política
        </button>
      </div>
    </Block>
  )
}

/* ------------------------------ Contacto ------------------------------ */

function Contact({ contact, onChange }) {
  return (
    <Block title="Contacto" hint="Si los dejas vacíos, los botones de WhatsApp y Llamar no aparecen en la página.">
      <div className="fields">
        <PhoneField label="WhatsApp" value={contact.whatsapp} onChange={(whatsapp) => onChange({ ...contact, whatsapp })} />
        <PhoneField label="Teléfono para llamar" value={contact.phone} onChange={(phone) => onChange({ ...contact, phone })} />
      </div>
    </Block>
  )
}

/** Se guarda como lada + número (p. ej. 526641234567). */
function PhoneField({ label, value, onChange }) {
  const [picked, setPicked] = useState('52') // lada elegida mientras el número está vacío
  const cc = value ? (value.startsWith('52') ? '52' : '1') : picked
  const local = value ? value.slice(cc.length) : ''
  const emit = (c, l) => {
    setPicked(c)
    const digits = l.replace(/\D/g, '').slice(0, 10)
    onChange(digits ? c + digits : '')
  }
  return (
    <label className="field">
      <span>{label}</span>
      <span className="phone">
        <select aria-label={`${label}: país`} value={cc} onChange={(e) => emit(e.target.value, local)}>
          <option value="52">MX +52</option>
          <option value="1">US +1</option>
        </select>
        <input type="tel" inputMode="numeric" placeholder="10 dígitos" value={local} onChange={(e) => emit(cc, e.target.value)} />
      </span>
    </label>
  )
}

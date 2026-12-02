import { useEffect, useRef, useState } from 'react'
import Admin from './components/Admin.jsx'
import Booking from './components/Booking.jsx'
import { portfolio, shop, tagLabels } from './data/elcutz.js'
import { useSettings } from './lib/settings.js'
import { DAY_NAMES, durationText, formatTime } from './lib/time.js'

const mapsQuery = encodeURIComponent(`${shop.name}, ${shop.address}`)
const instagramUrl = `https://www.instagram.com/${shop.instagram}`
const YEAR = new Date().getFullYear()

/** Junta días seguidos con el mismo horario: "Lunes a sábado · 10:00 AM – 7:00 PM". */
function groupHours(weeklyHours) {
  const order = [1, 2, 3, 4, 5, 6, 0] // la semana empieza en lunes
  const label = (d) => {
    const h = weeklyHours.find((x) => x.day === d)
    return h ? `${formatTime(h.open)} – ${formatTime(h.close)}` : 'Cerrado'
  }
  const groups = []
  for (const d of order) {
    const last = groups.at(-1)
    if (last && last.hours === label(d)) last.to = d
    else groups.push({ from: d, to: d, hours: label(d) })
  }
  return groups.map((g) => ({
    days: g.from === g.to ? DAY_NAMES[g.from] : `${DAY_NAMES[g.from]} a ${DAY_NAMES[g.to].toLowerCase()}`,
    hours: g.hours,
  }))
}

function Wordmark({ size }) {
  return (
    <span className="wordmark" style={{ fontSize: size }}>
      el<span className="accent">cutz</span>
    </span>
  )
}

function Arrow() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

function InstagramIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" />
    </svg>
  )
}

/** Todos los botones de "Agendar" abren la página de citas (#reservar). */
function BookButton({ children, className = 'btn btn-accent', onClick }) {
  return (
    <a className={className} href="#reservar" onClick={onClick}>
      {children}
    </a>
  )
}

function Header() {
  return (
    <header className="site-header">
      <div className="container header-row">
        <a href="#inicio" aria-label={`${shop.name}, inicio`}>
          <Wordmark size={38} />
        </a>
        <nav aria-label="Principal" className="nav">
          <a href="#servicios">Servicios</a>
          <a href="#trabajos">Trabajos</a>
          <a href="#ubicacion">Ubicación</a>
        </nav>
        <BookButton>Agendar cita</BookButton>
      </div>
    </header>
  )
}

function Hero() {
  return (
    <section id="inicio" className="container hero">
      <div className="hero-text">
        <p className="eyebrow">BARBERÍA · {shop.city.toUpperCase()}</p>
        <h1 className="display">
          {shop.tagline[0]}
          <br />
          {shop.tagline[1]}
        </h1>
        <p className="lead">{shop.bio}</p>
        <div className="row">
          <BookButton className="btn btn-accent btn-lg">
            Agendar mi cita <Arrow />
          </BookButton>
          <a className="btn btn-outline btn-lg" href="#trabajos">
            Ver trabajos
          </a>
        </div>
      </div>
      <img className="hero-img" src="/fotos/hero.jpg" alt="Mid fade con barba hecho en El Cutz" />
    </section>
  )
}

function SectionHead({ eyebrow, title, children }) {
  return (
    <div className="section-head">
      <div className="stack-8">
        <p className="eyebrow">{eyebrow}</p>
        <h2 className="display h2">{title}</h2>
      </div>
      {children}
    </div>
  )
}

function Services({ onPick }) {
  const { services } = useSettings()
  return (
    <section id="servicios" className="band">
      <div className="container section">
        <SectionHead eyebrow="SERVICIOS" title="Elige tu corte">
          <p className="muted narrow">Precios claros en pesos, sin sorpresas.</p>
        </SectionHead>
        <div className="grid services">
          {services.map((s) => (
            <article key={s.name} className="card service">
              <div className="service-top">
                <h3>{s.name}</h3>
                <span className="price">${s.price}</span>
              </div>
              <p className="muted">{s.description}</p>
              <div className="service-foot">
                <span className="muted small">{durationText(s.minutes)}</span>
                <BookButton className="link-strong" onClick={() => onPick(s.name)}>
                  Reservar
                </BookButton>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

function Portfolio() {
  const [filter, setFilter] = useState('todos')
  const [open, setOpen] = useState(null)
  const dialogRef = useRef(null)

  const tags = Object.keys(tagLabels).filter((t) => portfolio.some((p) => p.tags.includes(t)))
  const shown = filter === 'todos' ? portfolio : portfolio.filter((p) => p.tags.includes(filter))

  useEffect(() => {
    const d = dialogRef.current
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  return (
    <section id="trabajos" className="container section">
      <SectionHead eyebrow="TRABAJOS RECIENTES" title="El portafolio">
        <a className="link-strong icon-link" href={instagramUrl} target="_blank" rel="noopener noreferrer">
          <InstagramIcon /> Más en @{shop.instagram}
        </a>
      </SectionHead>

      <div role="group" aria-label="Filtrar trabajos" className="row">
        {['todos', ...tags].map((t) => (
          <button
            key={t}
            type="button"
            className={`chip ${filter === t ? 'chip-on' : ''}`}
            aria-pressed={filter === t}
            onClick={() => setFilter(t)}
          >
            {t === 'todos' ? 'Todos' : tagLabels[t]}
          </button>
        ))}
      </div>

      <div className="grid gallery">
        {shown.map((p) => (
          <figure key={p.file} className="photo">
            <button type="button" onClick={() => setOpen(p)} aria-label={`Ver foto: ${p.caption}`}>
              <img src={`/fotos/${p.file}`} alt={p.alt} loading="lazy" />
            </button>
            <figcaption>{p.caption}</figcaption>
          </figure>
        ))}
      </div>

      <dialog
        ref={dialogRef}
        className="viewer"
        onClose={() => setOpen(null)}
        onClick={(e) => e.target === dialogRef.current && setOpen(null)}
      >
        {open && (
          <figure>
            <img src={`/fotos/${open.file}`} alt={open.alt} />
            <figcaption>{open.caption}</figcaption>
          </figure>
        )}
        <button type="button" className="viewer-close" onClick={() => setOpen(null)} aria-label="Cerrar">
          ✕
        </button>
      </dialog>
    </section>
  )
}

function Location() {
  const { weeklyHours, policies, contact } = useSettings()
  const hours = groupHours(weeklyHours)
  return (
    <section id="ubicacion" className="band">
      <div className="container section location">
        <div className="stack-24 location-info">
          <SectionHead eyebrow="VISÍTANOS" title="Ubicación y horario" />
          <p className="address">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M12 22s7-6.2 7-12a7 7 0 10-14 0c0 5.8 7 12 7 12z" />
              <circle cx="12" cy="10" r="2.5" />
            </svg>
            {shop.address}
          </p>
          <dl className="hours">
            {hours.map((h) => (
              <div key={h.days}>
                <dt>{h.days}</dt>
                <dd>{h.hours}</dd>
              </div>
            ))}
          </dl>
          <div className="row">
            <a
              className="btn btn-accent"
              href={`https://www.google.com/maps/dir/?api=1&destination=${mapsQuery}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Cómo llegar
            </a>
            {contact.whatsapp && (
              <a className="btn btn-outline" href={`https://wa.me/${contact.whatsapp}`} target="_blank" rel="noopener noreferrer">
                WhatsApp
              </a>
            )}
            {contact.phone && (
              <a className="btn btn-outline" href={`tel:+${contact.phone}`}>
                Llamar
              </a>
            )}
          </div>
          <div className="card policies">
            <strong>Políticas</strong>
            {policies.map((p) => (
              <span key={p}>{p}</span>
            ))}
          </div>
        </div>
        <iframe
          className="map"
          title={`Mapa: ${shop.address}`}
          src={`https://www.google.com/maps?q=${mapsQuery}&z=16&output=embed`}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
        />
      </div>
    </section>
  )
}

function FinalCta() {
  return (
    <section className="container cta-wrap">
      <div className="cta">
        <h2 className="display h2">¿Listo para el corte?</h2>
        <BookButton className="btn btn-dark btn-xl">Agendar ahora</BookButton>
      </div>
    </section>
  )
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-row">
        <Wordmark size={28} />
        <a className="icon-link" href={instagramUrl} target="_blank" rel="noopener noreferrer">
          <InstagramIcon /> Instagram
        </a>
        <span className="muted small">
          © {YEAR} {shop.name} · {shop.city}
        </span>
      </div>
    </footer>
  )
}

/** Páginas: '#admin' = panel, '#reservar' = página de citas, cualquier otro = página principal. */
const pageFromHash = () => {
  const h = window.location.hash
  return h === '#admin' ? 'admin' : h === '#reservar' ? 'reservar' : 'inicio'
}

export default function App() {
  const [page, setPage] = useState(pageFromHash)
  const [service, setService] = useState(null)

  useEffect(() => {
    const onHash = () => {
      const next = pageFromHash()
      setPage(next)
      const h = window.location.hash
      requestAnimationFrame(() => {
        // En la página principal baja a la sección pedida; al cambiar de página, empieza arriba.
        const target = next === 'inicio' && h.length > 1 ? document.querySelector(h) : null
        if (target) target.scrollIntoView()
        else window.scrollTo({ top: 0, behavior: 'instant' })
      })
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  if (page === 'admin') return <Admin />

  return (
    <>
      <Header />
      <main>
        {page === 'reservar' ? (
          <>
            <div className="container back-row">
              <a className="link-strong" href="#inicio">
                ← Volver al inicio
              </a>
            </div>
            <Booking service={service} onService={setService} />
          </>
        ) : (
          <>
            <Hero />
            <Services onPick={setService} />
            <Portfolio />
            <Location />
            <FinalCta />
          </>
        )}
      </main>
      <Footer />
    </>
  )
}

/**
 * Todo el contenido de la página de El Cutz vive aquí.
 * Para cambiar un precio, un texto o el horario, edita solo este archivo.
 *
 * Origen: perfil de El Cutz en Always Fresh (AF/src/seed/el-cutz.ts) y el mockup.
 * Lo marcado TODO falta confirmarlo con El Cutz antes de publicar.
 */

export const shop = {
  name: 'El Cutz',
  tagline: ['Cortes limpios.', 'Cero espera.'],
  // TODO: confirmar el texto con El Cutz.
  bio: 'Elige tu corte, aparta la hora que te quede y llega directo a la silla.',
  city: 'Tijuana',
  address: 'Boulevard del Refugio 9721, Tijuana, B.C.',
  instagram: 'elcutz_',
  accent: '#FF4FA3',

  // TODO: teléfono y WhatsApp reales, solo dígitos con lada (p. ej. '526641234567').
  // Mientras estén vacíos, los botones de WhatsApp y Llamar no se muestran.
  whatsapp: '',
  phone: '',
}

/**
 * Reglas de la agenda en línea (sección "Reservar" y panel en /#admin).
 */
export const booking = {
  timeZone: 'America/Tijuana',
  slotMinutes: 60, // cada cuánto empieza una cita (60 = 10:00, 11:00, 12:00…)
  daysAhead: 21, // cuántos días hacia adelante se puede reservar
  minNoticeMinutes: 60, // anticipación mínima para reservar el mismo día
}

/** Todos duran 60 minutos. Precios en MXN. */
export const services = [
  { name: 'Corte', price: 200, minutes: 60, description: 'Fade, taper o el estilo que traigas en mente.' },
  { name: 'Corte y barba', price: 350, minutes: 60, description: 'El combo completo: corte más barba perfilada.' },
  { name: 'Corte y ceja', price: 250, minutes: 60, description: 'Corte con ceja limpia y definida.' },
  { name: 'Corte y diseño', price: 250, minutes: 60, description: 'Corte con líneas o diseño a mano alzada.' },
]

/**
 * Fotos de @elcutz_ (capturas de Instagram, baja calidad).
 * TODO: reemplazar por las originales en public/fotos/ con el mismo nombre.
 */
export const portfolio = [
  { file: 'g1.jpg', caption: 'Low fade + textura', alt: 'Low fade con textura arriba', tags: ['fade', 'textura'] },
  { file: 'g2.jpg', caption: 'Burst fade mullet', alt: 'Mullet con burst fade', tags: ['fade'] },
  { file: 'g3.jpg', caption: 'Buzz fade', alt: 'Buzz cut con fade', tags: ['fade'] },
  { file: 'hero.jpg', caption: 'Mid fade + barba', alt: 'Mid fade con barba', tags: ['fade', 'barba'] },
  { file: 'g4.jpg', caption: 'Taper + barba', alt: 'Taper con barba', tags: ['taper', 'barba'] },
  { file: 'g5.jpg', caption: 'Corte con volumen', alt: 'Corte con volumen arriba', tags: ['textura'] },
  { file: 'g6.jpg', caption: 'Acabado limpio', alt: 'Acabado con brocha al terminar el corte', tags: [] },
  { file: 'g7.jpg', caption: 'En la silla', alt: 'Cliente en la silla durante el corte', tags: [] },
]

export const tagLabels = { fade: 'Fades', taper: 'Taper', barba: 'Barba', textura: 'Textura' }

/**
 * TODO: horario real. Provisional: lunes a sábado de 10:00 a 19:00.
 * 0 = domingo … 6 = sábado. Días sin rango = cerrado.
 */
export const weeklyHours = [
  { day: 1, open: '10:00', close: '19:00' },
  { day: 2, open: '10:00', close: '19:00' },
  { day: 3, open: '10:00', close: '19:00' },
  { day: 4, open: '10:00', close: '19:00' },
  { day: 5, open: '10:00', close: '19:00' },
  { day: 6, open: '10:00', close: '19:00' },
]

/** TODO: confirmar las políticas con El Cutz (vienen de AF). */
export const policies = [
  'Depósito de $100 para apartar, se descuenta del total.',
  'Cancela o cambia sin costo hasta 24 h antes.',
  'Tolerancia de 10 min; después se reagenda.',
]

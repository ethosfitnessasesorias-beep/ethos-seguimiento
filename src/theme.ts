// ETHOS GYM design tokens — black / red / Montserrat system.
// Los valores salen de variables CSS (src/themes.css): así la interfaz del cliente
// puede cambiar de aspecto según su rango. Sin tema activo valen lo de siempre.
export const colors = {
  bg: 'var(--bg)',
  surface1: 'var(--surface1)',
  surface2: 'var(--surface2)',
  text: 'var(--text)',
  accent: 'var(--accent)',
  accentHover: '#f0331f',
  // status / category accents
  green: 'var(--green)',
  amber: 'var(--amber)',
  teal: '#2dd4bf',
  purple: '#a78bfa',
} as const

// Muted text helper (alpha over the text colour).
export const mut = (a: number) => `rgba(var(--text-rgb),${a})`

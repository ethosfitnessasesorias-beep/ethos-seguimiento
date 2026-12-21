// ============================================================
//  Tiempo ACTIVO de un entreno: solo cuenta mientras la sesión está abierta
//  en pantalla. Si el socio sale y vuelve al día siguiente, no suma esas horas.
// ============================================================
// Se guarda en el dispositivo (localStorage) por sesión:
//   ms    → tiempo ya acumulado
//   since → inicio del tramo abierto ahora (null si está cerrada)
//   beat  → último «latido» del tramo abierto (por si el móvil mata la app
//           sin avisar: entonces se cuenta solo hasta el último latido)

const KEY = (id: string) => `ethos.wk.active.${id}`
const MAX_TRAMO = 3 * 3600_000 // un tramo abierto no cuenta más de 3 h
const BEAT_MS = 15_000

interface Rec { ms: number; since: number | null; beat: number | null }

function read(id: string): Rec | null {
  try { const r = JSON.parse(localStorage.getItem(KEY(id)) ?? 'null'); return r && typeof r.ms === 'number' ? r : null } catch { return null }
}
function write(id: string, r: Rec) { try { localStorage.setItem(KEY(id), JSON.stringify(r)) } catch { /* sin almacenamiento */ } }

/** Cierra un tramo que quedó abierto (app cerrada de golpe): cuenta hasta el último latido. */
function settle(r: Rec): Rec {
  if (r.since == null) return r
  const end = r.beat ?? r.since
  return { ms: r.ms + Math.min(MAX_TRAMO, Math.max(0, end - r.since)), since: null, beat: null }
}

/** Abre un tramo. Si no había nada guardado (sesión de antes de este cambio u otro
 *  dispositivo), se parte del tiempo desde el inicio solo si es razonable (≤ 3 h). */
export function openActive(id: string, startedAt: string | null): void {
  const now = Date.now()
  let r = read(id)
  if (!r) {
    const fromStart = startedAt ? now - new Date(startedAt).getTime() : 0
    r = { ms: fromStart > 0 && fromStart <= MAX_TRAMO ? fromStart : 0, since: null, beat: null }
  }
  r = settle(r)
  write(id, { ...r, since: now, beat: now })
}

/** Latido mientras está abierta (para no perder tiempo si el móvil cierra la app). */
export function beatActive(id: string): void {
  const r = read(id)
  if (r && r.since != null) write(id, { ...r, beat: Date.now() })
}

/** Cierra el tramo actual (salir, pasar a segundo plano, terminar). */
export function closeActive(id: string): void {
  const r = read(id)
  if (!r || r.since == null) return
  const now = Date.now()
  write(id, { ms: r.ms + Math.min(MAX_TRAMO, Math.max(0, now - r.since)), since: null, beat: null })
}

/** Milisegundos activos hasta ahora (incluye el tramo abierto). null si no hay registro. */
export function activeMs(id: string): number | null {
  const r = read(id)
  if (!r) return null
  return r.ms + (r.since != null ? Math.min(MAX_TRAMO, Math.max(0, Date.now() - r.since)) : 0)
}

export const ACTIVE_BEAT_MS = BEAT_MS

/** Duración en minutos para mostrar: la activa si se guardó; si no, inicio→fin
 *  solo cuando es creíble (≤ 4 h). Así no salen «24 h» de sesiones retomadas. */
export function workoutMinutes(w: { started_at: string | null; finished_at: string | null; active_s?: number | null }): number | null {
  if (w.active_s != null && w.active_s > 0) return Math.max(1, Math.round(w.active_s / 60))
  if (!w.started_at || !w.finished_at) return null
  const m = Math.round((Date.parse(w.finished_at) - Date.parse(w.started_at)) / 60000)
  return m >= 0 && m <= 240 ? m : null
}

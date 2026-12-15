import { supabase } from './supabase'

// ============================================================
//  Estado del cliente (tabla client_state)
// ============================================================
// Preferencias pequeñas que deben seguir al cliente de un móvil a otro:
// tutorial visto, logros ya celebrados y Zeus elegido. Antes iban dentro de la
// sesión del usuario (crecía con cada logro y viajaba en cada petición).
// Si la tabla aún no existe (SQL v42 sin ejecutar), todo sigue funcionando con
// lo guardado en el dispositivo.

export interface Prefs {
  tour_done?: boolean
  logros_seen?: { logros: string[]; rango: string }
  zeus_skin?: string | null
  ui_skin?: string | null
}

const cache = new Map<string, Promise<Prefs | null>>()

async function load(uid: string): Promise<Prefs | null> {
  const { data, error } = await supabase.from('client_state').select('prefs').eq('client_id', uid).maybeSingle()
  if (error) return legacy() // tabla sin crear o sin conexión
  if (data) { void clearLegacy(); return (data.prefs ?? {}) as Prefs }
  // Primera vez con la tabla: se traen los valores antiguos de la sesión.
  const old = await legacy()
  if (old && Object.keys(old).length) {
    const { error: e } = await supabase.from('client_state').upsert({ client_id: uid, prefs: old }, { onConflict: 'client_id' })
    if (!e) void clearLegacy()
  }
  return old
}

/** Valores que versiones anteriores guardaban en la sesión del usuario. */
async function legacy(): Promise<Prefs | null> {
  try {
    const { data } = await supabase.auth.getUser()
    const m = (data.user?.user_metadata ?? {}) as Record<string, unknown>
    const p: Prefs = {}
    if (m.tour_done) p.tour_done = true
    const ls = m.logros_seen as Prefs['logros_seen'] | undefined
    if (ls && Array.isArray(ls.logros)) p.logros_seen = ls
    if (typeof m.zeus_skin === 'string') p.zeus_skin = m.zeus_skin
    return p
  } catch {
    return null
  }
}

/** Vacía lo antiguo de la sesión para que deje de viajar en cada petición. */
async function clearLegacy(): Promise<void> {
  try {
    const { data } = await supabase.auth.getUser()
    const m = (data.user?.user_metadata ?? {}) as Record<string, unknown>
    const OLD = ['logros_seen', 'zeus_skin', 'ranking_optin', 'logros_notified', 'rango_notified', 'weekly_sent']
    if (OLD.some((k) => m[k] != null)) await supabase.auth.updateUser({ data: Object.fromEntries(OLD.map((k) => [k, null])) })
  } catch { /* se intentará la próxima vez */ }
}

/** Preferencias del cliente (una sola lectura por sesión). null = no disponibles. */
export function getPrefs(uid: string): Promise<Prefs | null> {
  let p = cache.get(uid)
  if (!p) { p = load(uid).catch(() => null); cache.set(uid, p) }
  return p
}

/** Guarda cambios de preferencias (se mezclan con lo que hubiera). */
export async function setPrefs(uid: string, patch: Prefs): Promise<void> {
  const cur = (await getPrefs(uid)) ?? {}
  const next = { ...cur, ...patch }
  cache.set(uid, Promise.resolve(next))
  try {
    await supabase.from('client_state').upsert({ client_id: uid, prefs: next }, { onConflict: 'client_id' })
  } catch { /* se queda en el dispositivo */ }
}

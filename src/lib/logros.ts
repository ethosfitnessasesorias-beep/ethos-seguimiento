import { supabase } from './supabase'
import { getPrefs, setPrefs } from './clientState'
import type { Profile } from './db'
import type { ZeusRango } from '../components/zeus/Zeus'
import { computeProgreso, loadLogrosDataWith, RANGOS, type LogrosData, type Progreso } from './logrosCore'

// ============================================================
//  LOGROS en la app: carga con la sesión del cliente, lo ya celebrado,
//  modo demostración y Zeus elegido. El cálculo está en logrosCore.
// ============================================================
export * from './logrosCore'

// El historial completo (todas las series) es la lectura más cara de la app.
// Se reutiliza durante un rato al volver al Inicio en vez de pedirlo otra vez.
const DATA_TTL = 90_000
let dataCache: { id: string; at: number; p: Promise<LogrosData> } | null = null
export function loadLogrosData(p: Profile): Promise<LogrosData> {
  if (dataCache && dataCache.id === p.id && Date.now() - dataCache.at < DATA_TTL) return dataCache.p
  const pr = loadLogrosDataWith(supabase, p)
  dataCache = { id: p.id, at: Date.now(), p: pr }
  pr.catch(() => { if (dataCache?.p === pr) dataCache = null })
  return pr
}

export async function loadProgreso(p: Profile): Promise<Progreso> {
  return computeProgreso(await loadLogrosData(p))
}

// ---------- Lo ya celebrado (para animar sólo lo nuevo) ----------
// Se guarda en la cuenta del cliente (no se repite en otro móvil) y en el dispositivo.
interface Seen { logros: string[]; rango: string }
const LS = (uid: string) => `ethos.logros.v1.${uid}`

export async function getSeen(uid: string): Promise<Seen | null> {
  try { const v = localStorage.getItem(LS(uid)); if (v) return JSON.parse(v) as Seen } catch { /* nada */ }
  const s = (await getPrefs(uid))?.logros_seen
  return s && Array.isArray(s.logros) ? s : null
}

// ---------- Modo demostración (cuentas de pruebas) ----------
// Muestra todo desbloqueado para enseñar la app; no toca los datos reales.
const DEMO = (uid: string) => `ethos.logros.demo.${uid}`
export function demoOn(uid: string): boolean { try { return localStorage.getItem(DEMO(uid)) === '1' } catch { return false } }
export function setDemo(uid: string, on: boolean) {
  try { if (on) localStorage.setItem(DEMO(uid), '1'); else localStorage.removeItem(DEMO(uid)) } catch { /* nada */ }
  window.dispatchEvent(new Event('ethos:zeus'))
}
export function applyDemo(p: Progreso): Progreso {
  const top = RANGOS[RANGOS.length - 1]
  return { ...p, logros: p.logros.map((l) => ({ ...l, done: true, value: Math.max(l.value, l.target) })), done: p.logros.length, xp: Math.max(p.xp, top.xp + 1240), rango: top, next: null, pct: 1 }
}

// ---------- Zeus elegido ----------
// Cada cliente puede vestir a Zeus con cualquier rango que ya haya desbloqueado.
const SKIN = (uid: string) => `ethos.zeus.skin.${uid}`
export function getSkin(uid: string): ZeusRango | null {
  try { const v = localStorage.getItem(SKIN(uid)); return (RANGOS.find((r) => r.id === v)?.id ?? null) } catch { return null }
}
export async function setSkin(uid: string, r: ZeusRango | null) {
  try { if (r) localStorage.setItem(SKIN(uid), r); else localStorage.removeItem(SKIN(uid)) } catch { /* nada */ }
  window.dispatchEvent(new Event('ethos:zeus'))
  await setPrefs(uid, { zeus_skin: r })
}
/** Recupera el Zeus elegido desde la cuenta (otro móvil). */
export async function syncSkin(uid: string) {
  if (getSkin(uid)) return
  try {
    const r = (await getPrefs(uid))?.zeus_skin
    if (r && RANGOS.some((x) => x.id === r)) { localStorage.setItem(SKIN(uid), r); window.dispatchEvent(new Event('ethos:zeus')) }
  } catch { /* nada */ }
}

// ---------- Interfaz elegida ----------
// Igual que el Zeus: por defecto la del rango alcanzado (la app evoluciona sola),
// y el cliente puede quedarse con la de cualquier rango que ya tenga.
const UI = (uid: string) => `ethos.ui.skin.${uid}`
export function getUi(uid: string): ZeusRango | null {
  try { const v = localStorage.getItem(UI(uid)); return (RANGOS.find((r) => r.id === v)?.id ?? null) } catch { return null }
}
export async function setUi(uid: string, r: ZeusRango | null) {
  try { if (r) localStorage.setItem(UI(uid), r); else localStorage.removeItem(UI(uid)) } catch { /* nada */ }
  window.dispatchEvent(new Event('ethos:zeus'))
  await setPrefs(uid, { ui_skin: r })
}
export async function syncUi(uid: string) {
  if (getUi(uid)) return
  try {
    const r = (await getPrefs(uid))?.ui_skin
    if (r && RANGOS.some((x) => x.id === r)) { localStorage.setItem(UI(uid), r); window.dispatchEvent(new Event('ethos:zeus')) }
  } catch { /* nada */ }
}
/** La interfaz que se muestra: la elegida (si ya está desbloqueada) o la del rango alcanzado. */
export function uiLocal(uid: string): ZeusRango {
  const max = rangoAlcanzado(uid)
  const ui = getUi(uid)
  const idx = (r: string) => RANGOS.findIndex((x) => x.id === r)
  return ui && idx(ui) <= idx(max) ? ui : max
}

/** Rango alcanzado guardado en este dispositivo. */
export function rangoAlcanzado(uid: string): ZeusRango {
  if (demoOn(uid)) return RANGOS[RANGOS.length - 1].id
  try { const v = localStorage.getItem(LS(uid)); const r = v ? (JSON.parse(v) as Seen).rango : null; return (RANGOS.find((x) => x.id === r)?.id ?? 'mortal') } catch { return 'mortal' }
}
/** El Zeus que se muestra: el elegido (si ya está desbloqueado) o el del rango alcanzado. */
export function rangoLocal(uid: string): ZeusRango {
  const max = rangoAlcanzado(uid)
  const skin = getSkin(uid)
  const idx = (r: string) => RANGOS.findIndex((x) => x.id === r)
  return skin && idx(skin) <= idx(max) ? skin : max
}

export async function saveSeen(uid: string, s: Seen): Promise<void> {
  try { localStorage.setItem(LS(uid), JSON.stringify(s)) } catch { /* nada */ }
  window.dispatchEvent(new Event('ethos:zeus'))
  await setPrefs(uid, { logros_seen: s })
}

import type { Profile } from './db'

// ============================================================
//  Funciones en desarrollo
// ============================================================
// Mientras una función esté en esta lista, SOLO la ven las cuentas marcadas
// como "pruebas" (Ajustes → MODO PRUEBAS). Para el resto de clientes la app
// funciona exactamente igual que antes: no ven nada nuevo, ni un botón.
//
// Cuando la función esté terminada y probada, se quita su nombre de la lista
// (una sola línea) y pasa a verla todo el mundo. Para esconderla otra vez,
// se vuelve a añadir.

export type Feature = 'rutinas' | 'academia' | 'experiencia'

export const FEATURE_LABELS: Record<Feature, string> = {
  rutinas: 'Rutinas de entrenamiento con ejercicios',
  academia: 'Academia (vídeos formativos por módulos)',
  experiencia: 'Zeus, tutorial de bienvenida, nuevo Inicio y perfil en Ajustes',
}

/** Funciones que todavía NO ven los clientes normales. */
// Lanzamiento (2026-12-15): rutinas, academia y experiencia (Zeus, logros, interfaz por rango)
// ya están publicadas para todos los clientes.
export const IN_DEVELOPMENT: Feature[] = []

/**
 * ¿Esta cuenta puede ver esta función?
 * - Si la función ya está publicada (no está en IN_DEVELOPMENT): todos.
 * - Si está en desarrollo: solo las cuentas de pruebas.
 * El entrenador siempre la ve, para poder construirla y revisarla.
 */
export function hasFeature(profile: Profile | null, f: Feature): boolean {
  if (!IN_DEVELOPMENT.includes(f)) return true
  if (!profile) return false
  if (profile.role === 'trainer') return true
  return profile.beta === true
}

/** ¿Queda alguna función oculta? (para avisar en Ajustes). */
export function anyInDevelopment(): boolean {
  return IN_DEVELOPMENT.length > 0
}

// ============================================================
//  Perfil de un ejercicio: tipo de carga y si es unilateral.
//  Sin dependencias del navegador (lo usa también el servidor).
// ============================================================
// · externa  → la carga son los kg apuntados (lo de siempre).
// · corporal → la carga es el peso del cliente × % que mueve + el lastre apuntado.
//              Ej.: dominadas con 60 kg de peso corporal y +5 kg de lastre = 62 kg.
// · asistida → peso del cliente × % − la asistencia apuntada (máquina o goma).
// Si el entrenador lo fija en la biblioteca (columnas load_type, bw_pct,
// unilateral) manda eso; si no, se deduce del nombre.

export type TipoCarga = 'externa' | 'corporal' | 'asistida'
export interface PerfilEjercicio { tipo: TipoCarga; pct: number; unilateral: boolean }

interface ExLike { name?: string | null; slug?: string | null; aliases?: string[] | null; load_type?: string | null; bw_pct?: number | null; unilateral?: boolean | null }

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

// % aproximado del peso corporal que se mueve en cada patrón.
const CORPORAL: [RegExp, number][] = [
  [/muscle.?up/, 1],
  [/dominad|pull.?up|chin.?up/, 0.95],
  [/fondos|\bdips?\b|paralelas/, 0.92],
  [/pistol/, 0.85],
  [/nordic|nordico/, 0.7],
  [/sissy/, 0.7],
  [/remo invertido|inverted row|australian/, 0.6],
  [/flexion(es)? (diamante|declinad)|diamond push|decline push/, 0.7],
  [/flexion|push.?up/, 0.65],
  [/elevacion(es)? de piernas|hanging leg|leg raise colgad/, 0.35],
]
const ASISTIDA = /asistid|assisted|con goma|con banda/
const SIN_CARGA_EXTERNA = /maquina|polea|cable|barra|mancuerna|disco|smith|multipower|kettlebell|lastrad|weighted|con peso|press|jalon|lat pulldown/
const UNILATERAL = /unilateral|a una mano|a un brazo|a una pierna|una pierna|un brazo|single.?(arm|leg)|one.?(arm|leg)|bulgar|zancad|lunge|split squat|step.?up|subida al banco|pistol|concentrad|kickback|patada|pajaro a una|remo con mancuerna|curl bayesian|bayesian/

export function perfilEjercicio(ex: ExLike | null | undefined, notaRutina?: string | null): PerfilEjercicio {
  const txt = norm([ex?.name, ex?.slug, ...(ex?.aliases ?? [])].filter(Boolean).join(' '))
  const nota = norm(notaRutina ?? '')
  let tipo: TipoCarga = 'externa', pct = 0
  if (ex?.load_type === 'corporal' || ex?.load_type === 'asistida' || ex?.load_type === 'externa') tipo = ex.load_type
  else if (txt) {
    const hit = CORPORAL.find(([re]) => re.test(txt))
    if (hit && ASISTIDA.test(txt)) tipo = 'asistida'
    else if (hit && !SIN_CARGA_EXTERNA.test(txt.replace(/dominadas? (lastrad|con peso)/, ''))) tipo = 'corporal'
    else if (hit && /lastrad|weighted|con peso/.test(txt)) tipo = 'corporal'
  }
  if (tipo !== 'externa') {
    const hit = CORPORAL.find(([re]) => re.test(txt))
    pct = ex?.bw_pct != null && ex.bw_pct > 0 ? (ex.bw_pct > 1.5 ? ex.bw_pct / 100 : ex.bw_pct) : hit ? hit[1] : 0.9
  }
  const unilateral = ex?.unilateral != null ? !!ex.unilateral : UNILATERAL.test(txt) || /reps? por (brazo|pierna|lado)|por lado|cada (brazo|pierna|lado)/.test(nota)
  return { tipo, pct, unilateral }
}

/** Carga real de una serie (kg) para el 1RM y el progreso. */
export function cargaEfectiva(p: PerfilEjercicio, kg: number, pesoCorporal: number | null): number {
  if (p.tipo === 'externa' || !pesoCorporal || pesoCorporal <= 0) return kg
  const base = pesoCorporal * p.pct
  return Math.max(0, Math.round((p.tipo === 'asistida' ? base - kg : base + kg) * 10) / 10)
}

/** Peso corporal en una fecha: el último pesaje de ese día o antes (si no, el primero; si no, el de la ficha). */
export function pesoEnFecha(pesos: { log_date: string; weight: number }[], fecha: string, ficha: number | null): number | null {
  if (!pesos.length) return ficha
  let v: number | null = null
  for (const p of pesos) { if (p.log_date <= fecha) v = Number(p.weight); else break }
  return v ?? Number(pesos[0].weight) ?? ficha
}

/** Nombre de la columna de kg en el registro de series. */
export const columnaKg = (p: PerfilEjercicio) => (p.tipo === 'corporal' ? 'LASTRE' : p.tipo === 'asistida' ? 'ASIST.' : 'KG')
/** Cómo se lee una serie apuntada (p. ej. «PC×8», «+5×8», «−20×6»). */
export function serieTxt(p: PerfilEjercicio, kg: number | null | undefined, reps: string | number): string {
  const k = Number(kg ?? 0)
  if (p.tipo === 'corporal') return `${k > 0 ? `+${k}` : 'PC'}×${reps}`
  if (p.tipo === 'asistida') return `${k > 0 ? `−${k}` : 'PC'}×${reps}`
  return `${kg ?? '—'}×${reps}`
}

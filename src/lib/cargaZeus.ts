// ============================================================
//  Consejo de carga de Zeus (doble progresión). Solo SUGIERE: el socio decide.
// ============================================================
// Regla:
//  · Manda la PRIMERA serie efectiva (la más fresca). Las siguientes pueden
//    bajar de reps por fatiga y no deben frenar la subida.
//  · Reps «efectivas» = reps + el margen que sobró respecto al RIR pautado
//    (si tocaba RIR 0 y dejaste 2 en reserva, cuentan como 2 reps más).
//  · Por encima del rango → subir. Cuánto: con el 1RM estimado (Epley) se
//    calcula el peso para caer en mitad del rango, con un tope de +10 %.
//  · En el tope del rango → subir un escalón.
//  · Dentro del rango → mantener y buscar 1 rep más.
//  · 2 o más reps por debajo del rango → bajar.
//  · Si hoy ya hay series hechas, se recalcula con la última de hoy para las
//    series que quedan (se adapta a cómo vas hoy).

export interface CargaSerie { w: number; r: number; rir: number | null }
export interface CargaPlan { lo: number | null; hi: number | null; rir: number | null }
export interface CargaConsejo {
  dir: 'up' | 'keep' | 'down'
  title: string
  text: string
  /** Botones: [principal, alternativa] (kg). */
  main: { kg: number; label: string }
  alt: { kg: number; label: string } | null
  live: boolean
}

const e1rm = (w: number, r: number) => (r <= 1 ? w : w * (1 + r / 30))
const step = (w: number) => (w >= 10 ? 2.5 : 1)
const snap = (v: number, ref: number) => { const s = step(ref); return Math.max(s, Math.round(v / s) * s) }
/** Siguiente peso «real» por encima / por debajo (múltiplos del escalón). */
const nextUp = (w: number) => { const s = step(w); return (Math.floor(w / s + 1e-9) + 1) * s }
const nextDown = (w: number) => { const s = step(w); return Math.max(s, (Math.ceil(w / s - 1e-9) - 1) * s) }
export const kgTxt = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',')

export function consejoCarga(plan: CargaPlan, prev: CargaSerie[], hoy: CargaSerie[], prevDate: string | null): CargaConsejo | null {
  const lo = plan.lo ?? plan.hi, hi = plan.hi ?? plan.lo
  if (hi == null || lo == null) return null
  const live = hoy.length > 0
  // Hoy: la última serie hecha; si no, la primera serie efectiva de la última vez.
  const ref = live ? hoy[hoy.length - 1] : prev[0]
  if (!ref || !(ref.w > 0) || !(ref.r > 0)) return null
  const margen = plan.rir != null && ref.rir != null ? Math.max(0, ref.rir - plan.rir) : 0
  const eff = ref.r + margen
  const w = ref.w
  const mid = Math.round((lo + hi) / 2)
  const cuando = live ? 'En tu última serie de hoy' : `La última vez${prevDate ? ` (${prevDate})` : ''}, en tu primera serie,`
  const hiciste = `${cuando} hiciste ${kgTxt(w)} kg × ${ref.r}${ref.rir != null ? ` a RIR ${ref.rir}` : ''}`
  const objetivo = `Tu rango es ${lo === hi ? lo : `${lo}-${hi}`} reps${plan.rir != null ? ` a RIR ${plan.rir}` : ''}`
  const margenTxt = margen > 0 ? ` (te sobraron ${margen} en reserva: cuentan como ${eff})` : ''
  const fatiga = !live && prev.length > 1 ? ' Manda la primera serie: que las siguientes bajen por cansancio es normal y no frena la subida.' : ''

  if (eff > hi) {
    // Peso para caer en mitad del rango con el RIR pautado, como mucho +10 %.
    const target = e1rm(w, eff) / (1 + (mid + (plan.rir ?? 0)) / 30)
    const up = Math.max(nextUp(w), Math.min(snap(target, w), snap(w * 1.1, w)))
    return {
      dir: 'up', live,
      title: live ? `Te sobra: sube a ${kgTxt(up)} kg en la siguiente` : `Sube a ${kgTxt(up)} kg`,
      text: `${hiciste}${margenTxt}. ${objetivo}: te pasaste del rango, así que toca subir. Con ${kgTxt(up)} kg deberías caer en unas ${mid} reps.${fatiga}`,
      main: { kg: up, label: `Subir a ${kgTxt(up)} kg` }, alt: { kg: w, label: `Mantener ${kgTxt(w)} kg` },
    }
  }
  if (eff === hi) {
    const up = nextUp(w)
    return {
      dir: 'up', live,
      title: live ? `Tope del rango: prueba ${kgTxt(up)} kg en la siguiente` : `Sube a ${kgTxt(up)} kg`,
      text: `${hiciste}${margenTxt}. ${objetivo}: llegaste al tope, así que sube un escalón (+${kgTxt(up - w)} kg). Es normal perder 2-3 reps al subir.${fatiga}`,
      main: { kg: up, label: `Subir a ${kgTxt(up)} kg` }, alt: { kg: w, label: `Mantener ${kgTxt(w)} kg` },
    }
  }
  if (eff >= lo - 1) {
    const meta = Math.min(hi, Math.max(lo, eff + 1))
    return {
      dir: 'keep', live,
      title: `Mantén ${kgTxt(w)} kg y busca ${meta} reps`,
      text: `${hiciste}${margenTxt}. ${objetivo}: estás dentro del rango. Mantén el peso y suma reps; cuando llegues a ${hi} en la primera serie, toca subir.${fatiga}`,
      main: { kg: w, label: `Mantener ${kgTxt(w)} kg` }, alt: { kg: nextUp(w), label: `Probar ${kgTxt(nextUp(w))} kg` },
    }
  }
  // Muy por debajo del rango: bajar para entrar en él.
  const target = e1rm(w, eff) / (1 + (lo + 1 + (plan.rir ?? 0)) / 30)
  const down = Math.min(nextDown(w), Math.max(snap(target, w), snap(w * 0.85, w)))
  return {
    dir: 'down', live,
    title: live ? `Baja a ${kgTxt(down)} kg en la siguiente` : `Baja a ${kgTxt(down)} kg`,
    text: `${hiciste}${margenTxt}. ${objetivo}: te quedaste por debajo del rango. Baja un poco para hacer las reps con buena técnica.`,
    main: { kg: down, label: `Bajar a ${kgTxt(down)} kg` }, alt: { kg: w, label: `Mantener ${kgTxt(w)} kg` },
  }
}

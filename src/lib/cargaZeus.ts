// ============================================================
//  Consejo de carga de Zeus (doble progresión). Solo SUGIERE: el socio decide.
// ============================================================
// Tiene en cuenta la sesión anterior, lo que toca hoy (rango y RIR) y lo que
// llevas hecho hoy, y cambia después de cada serie.
//
//  Reps «efectivas» = reps ± la diferencia con el RIR pautado (si tocaba RIR 0
//  y dejaste 2 en reserva, 12 reps cuentan como 14; si tocaba RIR 1 y fuiste al
//  fallo, 8 reps cuentan como 7).
//
//  ANTES de la primera serie (con la primera serie de la última vez):
//    · 3 o más reps por encima del rango → subir (calculado con el 1RM, máx. +10 %)
//    · en el tope o un poco por encima   → subida ligera (un escalón)
//    · dentro del rango                  → mantener y buscar 1 rep más
//    · 1 por debajo                      → mantener e intentar llegar al mínimo
//    · más abajo                         → bajar
//  ENTRE SERIES (con la última serie de hoy; cuenta con el cansancio):
//    · 3 o más por encima      → subir
//    · 1-2 por encima          → subida ligera o mantener (el cansancio te meterá en rango)
//    · dentro, con margen      → mantener
//    · justo en el mínimo      → bajada ligera (con el cansancio la siguiente saldría por debajo)
//    · por debajo              → bajar
//  AL ACABAR EL EJERCICIO: lo que toca la próxima vez (con la primera serie de hoy).
//
// Ejemplo (rango 12-15 a RIR 0): la semana pasada 7,5×13 → hoy «mantén 7,5»;
// sale 7,5×16 → «subida ligera o mantén»; sale 7,5×14 → «la próxima vez, 10 kg».
// Semana siguiente: 10×13 → «mantén»; si hubiera salido 10×12 → «baja a 7,5».

export interface CargaSerie { w: number; r: number; rir: number | null }
export interface CargaPlan { lo: number | null; hi: number | null; rir: number | null }
export interface CargaConsejo {
  dir: 'up' | 'keep' | 'down'
  /** antes de empezar, entre series o para la próxima vez */
  fase: 'inicio' | 'serie' | 'proxima'
  title: string
  text: string
  /** Botones para rellenar las series que faltan: [principal, alternativa]. */
  main: { kg: number; label: string } | null
  alt: { kg: number; label: string } | null
}

const e1rm = (w: number, r: number) => (r <= 1 ? w : w * (1 + r / 30))
const step = (w: number) => (w >= 5 ? 2.5 : 1)
const snap = (v: number, ref: number) => { const s = step(ref); return Math.max(s, Math.round(v / s) * s) }
/** Siguiente peso «real» por encima / por debajo (múltiplos del escalón). */
const nextUp = (w: number) => { const s = step(w); return (Math.floor(w / s + 1e-9) + 1) * s }
const nextDown = (w: number) => { const s = step(w); return Math.max(s, (Math.ceil(w / s - 1e-9) - 1) * s) }
export const kgTxt = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',')

export function consejoCarga(plan: CargaPlan, prev: CargaSerie[], hoy: CargaSerie[], prevDate: string | null, quedan: number): CargaConsejo | null {
  const lo = plan.lo ?? plan.hi, hi = plan.hi ?? plan.lo
  if (hi == null || lo == null) return null
  const fase: CargaConsejo['fase'] = !hoy.length ? 'inicio' : quedan > 0 ? 'serie' : 'proxima'
  const ref = fase === 'inicio' ? prev[0] : fase === 'serie' ? hoy[hoy.length - 1] : hoy[0]
  if (!ref || !(ref.w > 0) || !(ref.r > 0)) return null
  const dif = plan.rir != null && ref.rir != null ? ref.rir - plan.rir : 0
  const e = ref.r + dif
  const w = ref.w
  const mid = Math.round((lo + hi) / 2)
  const rango = `${lo === hi ? lo : `${lo}-${hi}`} reps${plan.rir != null ? ` a RIR ${plan.rir}` : ''}`
  const serieTxt = `${kgTxt(w)} kg × ${ref.r}${ref.rir != null ? ` a RIR ${ref.rir}` : ''}`
  const rirTxt = dif > 0 ? ` Te sobraron ${dif} en reserva, así que cuentan como ${e}.` : dif < 0 ? ` Fuiste más cerca del fallo de lo pautado, así que cuentan como ${e}.` : ''
  const intro = fase === 'inicio' ? `La última vez${prevDate ? ` (${prevDate})` : ''} tu primera serie fue ${serieTxt}.`
    : fase === 'serie' ? `Acabas de hacer ${serieTxt}.`
    : `Hoy tu primera serie fue ${serieTxt}.`
  const base = `${intro}${rirTxt} Tu rango es ${rango}.`
  const subirCalc = () => Math.max(nextUp(w), Math.min(snap(e1rm(w, e) / (1 + (mid + (plan.rir ?? 0)) / 30), w), snap(w * 1.1, w)))
  const bajarCalc = () => Math.min(nextDown(w), Math.max(snap(e1rm(w, e) / (1 + (lo + 1 + (plan.rir ?? 0)) / 30), w), snap(w * 0.85, w)))
  const btn = (kg: number, label: string) => (fase === 'proxima' ? null : { kg, label })
  const pre = fase === 'proxima' ? 'La próxima vez: ' : ''

  // Entre series: cuenta con el cansancio.
  if (fase === 'serie') {
    if (e >= hi + 3) { const up = subirCalc(); return { dir: 'up', fase, title: `Te sobra: sube a ${kgTxt(up)} kg`, text: `${base} Te has pasado bastante del rango: aunque el cansancio te quite alguna rep, con ${kgTxt(up)} kg seguirás dentro.`, main: btn(up, `Subir a ${kgTxt(up)} kg`), alt: btn(w, `Mantener ${kgTxt(w)} kg`) } }
    if (e > hi) { const up = nextUp(w); return { dir: 'up', fase, title: `Subida ligera a ${kgTxt(up)} kg o mantén`, text: `${base} Te has pasado del rango, pero por poco: si descansas poco, el cansancio ya te meterá en rango manteniendo ${kgTxt(w)} kg; si vas sobrado, sube a ${kgTxt(up)} kg.`, main: btn(up, `Subir a ${kgTxt(up)} kg`), alt: btn(w, `Mantener ${kgTxt(w)} kg`) } }
    if (e > lo) return { dir: 'keep', fase, title: `Mantén ${kgTxt(w)} kg`, text: `${base} Estás dentro del rango y con margen: aunque pierdas alguna rep por el cansancio, seguirás dentro.`, main: btn(w, `Mantener ${kgTxt(w)} kg`), alt: btn(nextDown(w), `Bajar a ${kgTxt(nextDown(w))} kg`) }
    if (e === lo) { const dn = nextDown(w); return { dir: 'down', fase, title: `Bajada ligera a ${kgTxt(dn)} kg`, text: `${base} Has llegado justo al mínimo: con el cansancio acumulado, la siguiente serie saldría por debajo del rango. Baja un poco para hacerla bien.`, main: btn(dn, `Bajar a ${kgTxt(dn)} kg`), alt: btn(w, `Mantener ${kgTxt(w)} kg`) } }
    const dn = bajarCalc()
    return { dir: 'down', fase, title: `Baja a ${kgTxt(dn)} kg`, text: `${base} Te has quedado por debajo del rango. Baja para volver a entrar en él con buena técnica.`, main: btn(dn, `Bajar a ${kgTxt(dn)} kg`), alt: btn(w, `Mantener ${kgTxt(w)} kg`) }
  }

  // Antes de empezar o para la próxima vez: manda la primera serie.
  if (e >= hi + 3) { const up = subirCalc(); return { dir: 'up', fase, title: `${pre}sube a ${kgTxt(up)} kg`.replace(/^s/, 'S'), text: `${base} Te pasaste bastante del rango, así que toca subir. Con ${kgTxt(up)} kg deberías caer en unas ${mid} reps.`, main: btn(up, `Subir a ${kgTxt(up)} kg`), alt: btn(w, `Mantener ${kgTxt(w)} kg`) } }
  if (e >= hi) { const up = nextUp(w); return { dir: 'up', fase, title: `${pre}subida ligera a ${kgTxt(up)} kg`.replace(/^s/, 'S'), text: `${base} Llegaste al tope del rango, así que toca una subida ligera. Es normal perder alguna rep al subir.`, main: btn(up, `Subir a ${kgTxt(up)} kg`), alt: btn(w, `Mantener ${kgTxt(w)} kg`) } }
  if (e >= lo - 1) {
    const meta = Math.min(hi, Math.max(lo, e + 1))
    return { dir: 'keep', fase, title: `${pre}mantén ${kgTxt(w)} kg y busca ${meta} reps`.replace(/^m/, 'M'), text: `${base} ${e >= lo ? 'Estás dentro del rango' : 'Te faltó poco para el mínimo'}: mantén el peso y suma reps. Cuando llegues a ${hi} en la primera serie, toca subir.`, main: btn(w, `Mantener ${kgTxt(w)} kg`), alt: btn(nextUp(w), `Probar ${kgTxt(nextUp(w))} kg`) }
  }
  const dn = bajarCalc()
  return { dir: 'down', fase, title: `${pre}baja a ${kgTxt(dn)} kg`.replace(/^b/, 'B'), text: `${base} Te quedaste por debajo del rango. Baja un poco para hacer las reps con buena técnica.`, main: btn(dn, `Bajar a ${kgTxt(dn)} kg`), alt: btn(w, `Mantener ${kgTxt(w)} kg`) }
}
